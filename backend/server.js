// ──────────────────────────────────────────────
// Backend – Galería de Imágenes con AWS S3
// Lab09 – Presigned URLs
// ──────────────────────────────────────────────

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import NodeClam from 'clamscan';
import {
  S3Client,
  PutObjectCommand,
  ListObjectsV2Command,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// ── Configuración ────────────────────────────
const {
  AWS_REGION,
  S3_BUCKET,
  AWS_ACCESS_KEY_ID,
  AWS_SECRET_ACCESS_KEY,
  PORT = 3001,
} = process.env;

if (!AWS_REGION || !S3_BUCKET || !AWS_ACCESS_KEY_ID || !AWS_SECRET_ACCESS_KEY) {
  console.error('❌ Faltan variables de entorno. Revisa el archivo .env');
  process.exit(1);
}

const s3 = new S3Client({
  region: AWS_REGION,
  credentials: {
    accessKeyId: AWS_ACCESS_KEY_ID,
    secretAccessKey: AWS_SECRET_ACCESS_KEY,
  },
});

const app = express();

// ── Middlewares ───────────────────────────────
app.use(cors({ origin: true }));
app.use(express.json());

// ── Rate Limiting ────────────────────────────
// Limitar subidas: máx 10 peticiones por IP cada 15 minutos
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes de subida. Intente de nuevo en 15 minutos.' },
});

// Rate limit global: máx 100 peticiones por IP por minuto
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Intente de nuevo en un momento.' },
});
app.use(globalLimiter);

// ── Multer (almacenamiento en memoria) ───────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
});

// ── Constantes de validación ─────────────────
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024; // 5 MB
const VIEW_EXPIRY = 900;    // 15 minutos
const PREFIX = 'originales/';

// ── Helpers ──────────────────────────────────
const randomString = (len = 6) => crypto.randomBytes(len).toString('hex').slice(0, len);
const sanitize = (name) => name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 200);

// ── ClamAV (opcional) ────────────────────────
let clamScanner = null;
(async () => {
  try {
    clamScanner = await new NodeClam().init({
      removeInfected: false,
      debugMode: false,
      clamdscan: {
        host: '127.0.0.1',
        port: 3310,
        timeout: 10000,
        localFallback: true,
      },
      preference: 'clamdscan',
    });
    console.log('✅ ClamAV conectado – escaneo antivirus activo');
  } catch {
    console.warn('⚠️  ClamAV no disponible – el escaneo antivirus estará deshabilitado');
    clamScanner = null;
  }
})();

// ──────────────────────────────────────────────
// POST /api/upload
// Recibe la imagen vía multipart, valida magic bytes,
// escanea con antivirus (si disponible) y sube a S3
// ──────────────────────────────────────────────
app.post('/api/upload', uploadLimiter, upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No se recibió ningún archivo' });
    }

    const { buffer, originalname, size } = req.file;

    // 1. Validar tamaño (doble check, multer ya limita)
    if (size > MAX_SIZE) {
      return res.status(400).json({ error: `El archivo excede el máximo de 5 MB` });
    }

    // 2. Validar magic bytes (contenido real del archivo)
    const detectedType = await fileTypeFromBuffer(buffer);
    if (!detectedType || !ALLOWED_TYPES.includes(detectedType.mime)) {
      return res.status(400).json({
        error: `Tipo de archivo no permitido. El contenido real es: ${detectedType?.mime || 'desconocido'}. Solo se aceptan: ${ALLOWED_TYPES.join(', ')}`,
      });
    }

    // 3. Escaneo antivirus con ClamAV (si está disponible)
    if (clamScanner) {
      try {
        const { Readable } = await import('node:stream');
        const stream = Readable.from(buffer);
        const { isInfected, viruses } = await clamScanner.scanStream(stream);
        if (isInfected) {
          console.error(`🦠 Archivo infectado detectado: ${originalname} – virus: ${viruses.join(', ')}`);
          return res.status(400).json({ error: 'El archivo fue rechazado por el escaneo antivirus' });
        }
        console.log(`🛡️  Archivo limpio: ${originalname}`);
      } catch (scanErr) {
        console.warn('⚠️  Error durante escaneo ClamAV (se permite la subida):', scanErr.message);
      }
    }

    // 4. Subir a S3
    const safeName = sanitize(originalname);
    const key = `${PREFIX}${Date.now()}-${randomString(6)}-${safeName}`;

    const command = new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      Body: buffer,
      ContentType: detectedType.mime,
      ServerSideEncryption: 'AES256',
    });

    await s3.send(command);

    res.json({ key, size, contentType: detectedType.mime });
  } catch (err) {
    console.error('Error en /api/upload:', err);
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'El archivo excede el máximo de 5 MB' });
    }
    res.status(500).json({ error: 'Error interno al subir la imagen' });
  }
});

// ──────────────────────────────────────────────
// GET /api/images
// Lista imágenes y genera presigned URLs de lectura
// ──────────────────────────────────────────────
app.get('/api/images', async (req, res) => {
  try {
    const listCommand = new ListObjectsV2Command({
      Bucket: S3_BUCKET,
      Prefix: PREFIX,
    });

    const { Contents = [] } = await s3.send(listCommand);

    // Filtrar objetos con tamaño > 0 (ignora la "carpeta" virtual)
    const objects = Contents.filter((obj) => obj.Size > 0);

    const images = await Promise.all(
      objects.map(async (obj) => {
        const getCommand = new GetObjectCommand({
          Bucket: S3_BUCKET,
          Key: obj.Key,
        });
        const url = await getSignedUrl(s3, getCommand, { expiresIn: VIEW_EXPIRY });
        return {
          key: obj.Key,
          size: obj.Size,
          lastModified: obj.LastModified,
          url,
        };
      })
    );

    // Ordenar por fecha descendente (más reciente primero)
    images.sort((a, b) => new Date(b.lastModified) - new Date(a.lastModified));

    res.json(images);
  } catch (err) {
    console.error('Error en /api/images:', err);
    res.status(500).json({ error: 'Error interno al listar imágenes' });
  }
});

// ──────────────────────────────────────────────
// DELETE /api/images/:key(*)
// Elimina una imagen del bucket
// ──────────────────────────────────────────────
app.delete('/api/images/:key(*)', async (req, res) => {
  try {
    const { key } = req.params;

    if (!key || !key.startsWith(PREFIX)) {
      return res.status(400).json({ error: 'Key inválida' });
    }

    const command = new DeleteObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
    });

    await s3.send(command);
    res.json({ deleted: true });
  } catch (err) {
    console.error('Error en DELETE /api/images:', err);
    res.status(500).json({ error: 'Error interno al eliminar la imagen' });
  }
});

// ── Health check ─────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', bucket: S3_BUCKET, region: AWS_REGION });
});

// ── Inicio del servidor ──────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Backend corriendo en http://localhost:${PORT}`);
  console.log(`   Bucket: ${S3_BUCKET}  |  Región: ${AWS_REGION}\n`);
});
