// ui/src/pages/Dashboard.jsx
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { getToken } from '../App';

const WS_URL = process.env.REACT_APP_WS_URL || 'ws://localhost/ws';

export default function Dashboard() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const wsRef = useRef(null);
  const streamRef = useRef(null);
  const frameRef = useRef(null);

  const [connected, setConnected] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [detections, setDetections] = useState([]);
  const [fps, setFps] = useState(0);
  const [totalDetections, setTotalDetections] = useState(0);
  const [recognized, setRecognized] = useState(0);
  const fpsCounter = useRef({ frames: 0, last: Date.now() });

  // ── Start camera ──────────────────────────────────────────────────────────
  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch (err) {
      alert('Camera access denied: ' + err.message);
    }
  }, []);

  // ── Stop camera ───────────────────────────────────────────────────────────
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // ── Connect WebSocket ─────────────────────────────────────────────────────
  const connectWS = useCallback(() => {
    const ws = new WebSocket(`${WS_URL}/stream`);
    wsRef.current = ws;

    ws.onopen = () => setConnected(true);
    ws.onclose = () => { setConnected(false); setStreaming(false); };
    ws.onerror = () => setConnected(false);

    ws.onmessage = e => {
      const data = JSON.parse(e.data);
      const dets = data.detections || [];
      setDetections(dets);
      if (dets.length > 0) {
        setTotalDetections(t => t + dets.length);
        setRecognized(r => r + dets.filter(d => d.name !== 'Unknown').length);
      }
      drawOverlay(dets);

      // FPS counter
      fpsCounter.current.frames++;
      const now = Date.now();
      if (now - fpsCounter.current.last >= 1000) {
        setFps(fpsCounter.current.frames);
        fpsCounter.current = { frames: 0, last: now };
      }
    };
  }, []);

  // ── Draw bounding boxes on canvas overlay ─────────────────────────────────
  const drawOverlay = (dets) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    dets.forEach(det => {
      const [x1, y1, x2, y2] = det.bbox;
      const isKnown = det.name !== 'Unknown';
      const color = isKnown ? '#00ffa3' : '#ff4d6d';

      // Box
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);

      // Corner accents
      const cs = 16;
      ctx.lineWidth = 3;
      [[x1,y1],[x2,y1],[x1,y2],[x2,y2]].forEach(([cx,cy]) => {
        const dx = cx === x1 ? 1 : -1;
        const dy = cy === y1 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(cx + dx * cs, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + dy * cs);
        ctx.stroke();
      });

      // Label background
      ctx.shadowBlur = 0;
      const label = `${det.name}  ${(det.score * 100).toFixed(0)}%`;
      ctx.font = 'bold 13px JetBrains Mono, monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = color;
      ctx.fillRect(x1, y1 - 26, tw + 16, 24);
      ctx.fillStyle = '#000';
      ctx.fillText(label, x1 + 8, y1 - 8);
    });
  };

  // ── Frame send loop ───────────────────────────────────────────────────────
  const sendFrames = useCallback(() => {
    if (!streaming || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const canvas = document.createElement('canvas');
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    const frame = canvas.toDataURL('image/jpeg', 0.7).split(',')[1];
    wsRef.current.send(JSON.stringify({ frame }));
  }, [streaming]);

  // ── Initialize on mount ───────────────────────────────────────────────────
  useEffect(() => {
    startCamera();
    connectWS();

    // Cleanup function that runs when component unmounts or page is left
    return () => {
      // Stop streaming first
      setStreaming(false);

      // Stop all camera tracks
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => {
          track.stop();
        });
        streamRef.current = null;
      }
      
      // Clear video source
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }

      // Close WebSocket
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      
      // Clear frame sending interval
      if (frameRef.current) {
        clearInterval(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [startCamera, connectWS]);

  useEffect(() => {
    clearInterval(frameRef.current);
    if (streaming) {
      frameRef.current = setInterval(sendFrames, 100); // 10fps to server
    }
  }, [streaming, sendFrames]);

  return (
    <div className="page">
      <div className="page-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
        <div>
          <div className="page-title">Live Dashboard</div>
          <div className="page-subtitle">Real-time ear detection & recognition stream</div>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className={`badge ${connected ? 'badge-ok' : 'badge-err'}`}>
            {connected ? '● WS Connected' : '○ Disconnected'}
          </span>
          <span className="badge badge-warn" style={{ fontFamily: 'var(--font-mono)' }}>
            {fps} FPS
          </span>
        </div>
      </div>

      {/* Stats */}
      <div className="stats-grid">
        <div className="stat-box">
          <div className="stat-label">Total Detections</div>
          <div className="stat-value">{totalDetections}</div>
          <div className="stat-sub">this session</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Recognized</div>
          <div className="stat-value" style={{ color: 'var(--green)' }}>{recognized}</div>
          <div className="stat-sub">known identities</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Unknown</div>
          <div className="stat-value" style={{ color: 'var(--accent2)' }}>{totalDetections - recognized}</div>
          <div className="stat-sub">unrecognized</div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Active Ears</div>
          <div className="stat-value" style={{ color: 'var(--accent)' }}>{detections.length}</div>
          <div className="stat-sub">in current frame</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 20 }}>

        {/* Video Feed */}
        <div className="card" style={{ padding: 0, overflow: 'hidden', position: 'relative' }}>
          <div style={{ position: 'relative', background: '#000', minHeight: 360 }}>
            <video
              ref={videoRef}
              autoPlay muted playsInline
              style={{ width: '100%', display: 'block', maxHeight: 480 }}
            />
            <canvas
              ref={canvasRef}
              style={{
                position: 'absolute', top: 0, left: 0,
                width: '100%', height: '100%', pointerEvents: 'none'
              }}
            />
            {!streaming && (
              <div style={{
                position: 'absolute', inset: 0, display: 'flex',
                alignItems: 'center', justifyContent: 'center',
                background: 'rgba(0,0,0,0.6)', flexDirection: 'column', gap: 12
              }}>
                <div style={{ fontSize: 48, color: 'var(--muted)' }}>◉</div>
                <div style={{ color: 'var(--muted)', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                  Stream paused
                </div>
              </div>
            )}
          </div>
          <div style={{ padding: 16, display: 'flex', gap: 10 }}>
            <button
              className={`btn ${streaming ? 'btn-danger' : 'btn-primary'}`}
              onClick={() => setStreaming(s => !s)}
              disabled={!connected}
            >
              {streaming ? '⏹ Stop Stream' : '▶ Start Stream'}
            </button>
            <button className="btn btn-ghost" onClick={() => { connectWS(); }}>
              ↻ Reconnect
            </button>
          </div>
        </div>

        {/* Live detections panel */}
        <div className="card">
          <div className="card-title">Live Detections</div>
          {detections.length === 0 ? (
            <div style={{ color: 'var(--muted)', fontSize: 13, fontFamily: 'var(--font-mono)', padding: '20px 0' }}>
              No ears detected in current frame
            </div>
          ) : (
            detections.map((det, i) => {
              const isKnown = det.name !== 'Unknown';
              return (
                <div key={i} style={{
                  padding: '12px 0',
                  borderBottom: '1px solid var(--border)',
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <span style={{
                      fontWeight: 700, fontSize: 14,
                      color: isKnown ? 'var(--green)' : 'var(--accent2)'
                    }}>
                      {det.name}
                    </span>
                    <span className={`badge ${isKnown ? 'badge-ok' : 'badge-err'}`}>
                      {(det.score * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="score-bar">
                    <div className="score-fill" style={{
                      width: `${det.score * 100}%`,
                      background: isKnown
                        ? 'linear-gradient(90deg, var(--green), rgba(0,255,163,0.4))'
                        : 'linear-gradient(90deg, var(--accent2), rgba(255,77,109,0.4))'
                    }} />
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 4, fontFamily: 'var(--font-mono)' }}>
                    bbox: [{det.bbox.join(', ')}]
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}