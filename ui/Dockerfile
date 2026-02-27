# ui/Dockerfile — Multi-stage: build React, serve with Nginx
FROM node:20-alpine AS builder

WORKDIR /app
COPY package.json .
RUN npm install --silent
COPY public/ ./public/
COPY src/ ./src/
RUN npm run build

# ── Production stage: serve with Nginx ──────────────────────────
FROM nginx:alpine

COPY --from=builder /app/build /usr/share/nginx/html

# React Router support — serve index.html for all routes
RUN echo 'server { \
  listen 3000; \
  root /usr/share/nginx/html; \
  location / { try_files $uri $uri/ /index.html; } \
}' > /etc/nginx/conf.d/default.conf

EXPOSE 3000
CMD ["nginx", "-g", "daemon off;"]
