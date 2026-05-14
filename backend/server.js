// ──────────────────────────────────────────────
// Backend – Galería de Imágenes con AWS S3
// Lab09 – Presigned URLs
// ──────────────────────────────────────────────

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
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

// ── Constantes de validación ─────────────────
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024; // 5 MB
const UPLOAD_EXPIRY = 300;  // 5 minutos
const VIEW_EXPIRY = 900;    // 15 minutos
const PREFIX = 'originales/';

// ── Helpers ──────────────────────────────────
const randomString = (len = 6) => crypto.randomBytes(len).toString('hex').slice(0, len);
const sanitize = (name) => name.replace(/[^a-zA-Z0-9._-]/g, '_');

// ──────────────────────────────────────────────
// POST /api/upload-url
// Genera una presigned URL para subir una imagen
// ──────────────────────────────────────────────
app.post('/api/upload-url', async (req, res) => {
  try {
    const { filename, contentType, sizeBytes } = req.body;

    // Validaciones
    if (!filename || !contentType || sizeBytes == null) {
      return res.status(400).json({ error: 'Faltan campos: filename, contentType, sizeBytes' });
    }
    if (!ALLOWED_TYPES.includes(contentType)) {
      return res.status(400).json({ error: `Tipo no permitido. Solo: ${ALLOWED_TYPES.join(', ')}` });
    }
    if (sizeBytes > MAX_SIZE) {
      return res.status(400).json({ error: `El archivo excede el máximo de 5 MB (${(sizeBytes / 1024 / 1024).toFixed(2)} MB)` });
    }

    const safeName = sanitize(filename);
    const key = `${PREFIX}${Date.now()}-${randomString(6)}-${safeName}`;

    const command = new PutObjectCommand({
      Bucket: S3_BUCKET,
      Key: key,
      ContentType: contentType,
      ServerSideEncryption: 'AES256',
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: UPLOAD_EXPIRY });

    res.json({ uploadUrl, key });
  } catch (err) {
    console.error('Error en /api/upload-url:', err);
    res.status(500).json({ error: 'Error interno al generar la URL de subida' });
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
