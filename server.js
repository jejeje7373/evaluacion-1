import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.disable('x-powered-by');

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self' http: https:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'"
].join('; ');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP_POLICY);
  next();
});

// Servir la carpeta de producción generada por Vite (dist)
app.use(express.static(path.join(__dirname, 'dist')));

// Redirigir únicamente peticiones GET desconocidas a index.html (soporte SPA)
app.get(/.*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.use((req, res) => {
  res.status(405).json({ error: 'Método HTTP no permitido.' });
});

// Escuchar en 0.0.0.0 para permitir conexiones desde fuera (EC2 / Red local)
app.listen(PORT, '0.0.0.0', () => {
  console.log('========================================================');
  console.log('HuertoHogar — Servidor Node.js (Express) Ejecutándose');
  console.log(`Puerto activo: ${PORT}`);
  console.log(`Local:         http://localhost:${PORT}`);
  console.log(`Servidor/EC2:  http://<IP_PUBLICA_EC2>:${PORT}`);
  console.log('========================================================');
});
