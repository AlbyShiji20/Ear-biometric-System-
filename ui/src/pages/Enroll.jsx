// ui/src/pages/Enroll.jsx
import React, { useRef, useState, useCallback, useEffect } from 'react';
import api from '../utils/api';

const TOTAL_SAMPLES = 20;
const CAPTURE_INTERVAL_MS = 300;

export default function Enroll() {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  const [name, setName] = useState('');
  const [step, setStep] = useState('idle'); // idle | camera | capturing | done | error
  const [frames, setFrames] = useState([]);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState(null);
  const [cameraReady, setCameraReady] = useState(false);

  // ── Clean up camera on unmount ────────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, []);

  const startCamera = async () => {
    if (!name.trim()) { 
      setMessage('Please enter a name first.'); 
      return; 
    }

    try {
      // Stop any existing stream first
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }

      // Set step to camera immediately to show the video element
      setStep('camera');
      setMessage('');

      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { 
          width: { ideal: 640 }, 
          height: { ideal: 480 },
          facingMode: 'user'
        } 
      });

      streamRef.current = stream;
      
      // Ensure video ref is attached and ready
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        
        // Fallback timeout to mark camera as ready
        const readyTimeout = setTimeout(() => {
          console.log('Camera ready via timeout');
          setCameraReady(true);
        }, 2000);

        // Wait for video to load metadata
        const onLoadedMetadata = () => {
          clearTimeout(readyTimeout);
          console.log('Video metadata loaded');
          videoRef.current.play().then(() => {
            console.log('Video playing');
            setCameraReady(true);
            setMessage('Position your ear clearly in the camera frame, then click Capture.');
          }).catch(err => {
            console.error('Play error:', err);
            setMessage('Failed to play video stream');
            setCameraReady(true); // Mark as ready anyway
          });
          videoRef.current.removeEventListener('loadedmetadata', onLoadedMetadata);
        };

        videoRef.current.addEventListener('loadedmetadata', onLoadedMetadata);

        // Handle load error
        videoRef.current.onerror = () => {
          clearTimeout(readyTimeout);
          console.error('Video error event');
          setMessage('Failed to load video stream');
          setCameraReady(false);
        };
      }
    } catch (err) {
      console.error('Camera error:', err);
      setMessage('Camera access denied: ' + err.message);
      setStep('idle');
      setCameraReady(false);
    }
  };

  const stopCamera = () => {
    clearInterval(timerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setStep('idle');
    setFrames([]);
  };

  const captureFrame = () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      console.warn('Video not ready for capture');
      return null;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        console.error('Failed to get canvas context');
        return null;
      }
      ctx.drawImage(video, 0, 0);
      return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
    } catch (err) {
      console.error('Frame capture error:', err);
      return null;
    }
  };

  const startCapture = useCallback(() => {
    if (!cameraReady) {
      setMessage('Camera is not ready yet. Please wait.');
      return;
    }
    
    setStep('capturing');
    setFrames([]);
    setMessage('');
    let count = 0;
    
    timerRef.current = setInterval(() => {
      const frame = captureFrame();
      if (frame) {
        count++;
        setFrames(f => [...f, frame]);
        if (count >= TOTAL_SAMPLES) {
          clearInterval(timerRef.current);
          setStep('submitting');
        }
      }
    }, CAPTURE_INTERVAL_MS);
  }, [cameraReady]);

  // Auto-submit when frames reach target
  useEffect(() => {
    if (step === 'submitting' && frames.length >= TOTAL_SAMPLES) {
      submitEnrollment(frames);
    }
  }, [step, frames]);

  const submitEnrollment = async (capturedFrames) => {
    try {
      const { data } = await api.post('/enroll', { 
        name: name.trim(), 
        frames: capturedFrames 
      });
      setResult(data);
      setStep('done');
      
      // Stop camera after successful enrollment
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setCameraReady(false);
    } catch (err) {
      setStep('error');
      setMessage(err.response?.data?.detail || 'Enrollment failed — no ear detected');
    }
  };

  const reset = () => {
    stopCamera();
    setName('');
    setFrames([]);
    setResult(null);
    setMessage('');
    setStep('idle');
    setCameraReady(false);
  };

  const progress = Math.min((frames.length / TOTAL_SAMPLES) * 100, 100);

  return (
    <div className="page" style={{ maxWidth: 720, margin: '0 auto' }}>
      <div className="page-header">
        <div className="page-title">Enroll New Identity</div>
        <div className="page-subtitle">Capture {TOTAL_SAMPLES} ear samples to register a person</div>
      </div>

      {/* Step 1 — Name */}
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-title">Step 1 — Identity Name</div>
        <div style={{ display: 'flex', gap: 12 }}>
          <input
            className="input"
            placeholder="Enter person's name..."
            value={name}
            onChange={e => setName(e.target.value)}
            disabled={step !== 'idle'}
          />
          {step === 'idle' ? (
            <button className="btn btn-primary" onClick={startCamera} style={{ whiteSpace: 'nowrap' }}>
              Open Camera →
            </button>
          ) : (
            <button className="btn btn-danger" onClick={reset}>✕ Cancel</button>
          )}
        </div>
        {message && step !== 'done' && (
          <div style={{ marginTop: 12, fontSize: 13, color: step === 'error' ? 'var(--accent2)' : 'var(--muted)', fontFamily: 'var(--font-mono)' }}>
            {step === 'error' ? '⚠ ' : 'ℹ '}{message}
          </div>
        )}
      </div>

      {/* Step 2 — Camera */}
      {(step === 'camera' || step === 'capturing' || step === 'submitting') && (
        <div className="card fade-up" style={{ marginBottom: 16 }}>
          <div className="card-title">Step 2 — Camera Capture</div>
          <div style={{ position: 'relative', background: '#000', borderRadius: 8, overflow: 'hidden', marginBottom: 16 }}>
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{ 
                width: '100%', 
                display: 'block', 
                maxHeight: 360,
                backgroundColor: '#000'
              }}
            />
            {!cameraReady && (
              <div style={{
                position: 'absolute', inset: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: 'rgba(0,0,0,0.8)', color: 'var(--muted)', fontFamily: 'var(--font-mono)', fontSize: 13
              }}>
                Loading camera...
              </div>
            )}
            {step === 'capturing' && (
              <div style={{
                position: 'absolute', top: 12, right: 12,
                background: 'rgba(0,0,0,0.7)', borderRadius: 6,
                padding: '6px 14px', fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--green)'
              }}>
                <span className="pulse">● REC</span> {frames.length}/{TOTAL_SAMPLES}
              </div>
            )}
            {/* Target reticle */}
            <div style={{
              position: 'absolute', inset: 0, display: 'flex',
              alignItems: 'center', justifyContent: 'center', pointerEvents: 'none'
            }}>
              <div style={{
                width: 120, height: 160, border: '2px solid rgba(0,229,255,0.4)',
                borderRadius: 8,
                boxShadow: '0 0 20px rgba(0,229,255,0.1) inset'
              }} />
            </div>
          </div>

          {/* Progress bar */}
          {step === 'capturing' && (
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', fontFamily: 'var(--font-mono)', marginBottom: 6 }}>
                <span>Capturing samples</span>
                <span>{frames.length} / {TOTAL_SAMPLES}</span>
              </div>
              <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{
                  height: '100%', borderRadius: 3,
                  background: 'linear-gradient(90deg, var(--accent), var(--green))',
                  width: `${progress}%`, transition: 'width 0.2s'
                }} />
              </div>
            </div>
          )}

          {step === 'submitting' && (
            <div style={{ textAlign: 'center', padding: '8px 0', color: 'var(--accent)', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
              <span className="pulse">⟳ Submitting to server...</span>
            </div>
          )}

          {step === 'camera' && (
            <div style={{ display: 'flex', gap: 10 }}>
              <button 
                className="btn btn-primary" 
                onClick={startCapture} 
                style={{ flex: 1, justifyContent: 'center' }}
                disabled={!cameraReady}
              >
                ◉ Start Capturing {TOTAL_SAMPLES} Samples
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step 3 — Done */}
      {step === 'done' && result && (
        <div className="card fade-up" style={{ textAlign: 'center', padding: '40px 24px' }}>
          <div style={{ fontSize: 48, marginBottom: 16 }}>✓</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--green)', marginBottom: 8 }}>
            Enrollment Successful
          </div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>
            Name: <span style={{ color: 'var(--text)' }}>{result.name}</span>
          </div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)', marginBottom: 24 }}>
            Samples saved: <span style={{ color: 'var(--accent)' }}>{result.enrolled}</span>
          </div>
          <button className="btn btn-primary" onClick={reset}>
            + Enroll Another Person
          </button>
        </div>
      )}
    </div>
  );
}