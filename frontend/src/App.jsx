import { useState, useEffect, useCallback } from 'react';
import UploadForm from './components/UploadForm';
import Gallery from './components/Gallery';

const API = 'http://localhost:3001';

export default function App() {
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null); // { text, type: 'success' | 'error' | 'info' }

  // Mostrar mensaje temporal
  const flash = useCallback((text, type = 'info', duration = 4000) => {
    setMessage({ text, type });
    if (duration > 0) setTimeout(() => setMessage(null), duration);
  }, []);

  // Cargar imágenes
  const fetchImages = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API}/api/images`);
      if (!res.ok) throw new Error('Error al obtener imágenes');
      const data = await res.json();
      setImages(data);
    } catch (err) {
      flash(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [flash]);

  useEffect(() => {
    fetchImages();
  }, [fetchImages]);

  // Subir imagen
  const handleUpload = async (file) => {
    try {
      flash('Paso 1: Solicitando URL de subida...', 'info', 0);
      console.log('STEP 1: Requesting presigned URL...');

      // 1. Solicitar presigned URL
      const urlRes = await fetch(`${API}/api/upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type,
          sizeBytes: file.size,
        }),
      });

      console.log('STEP 1 response status:', urlRes.status);

      if (!urlRes.ok) {
        const err = await urlRes.json();
        throw new Error(err.error || 'Error al solicitar URL');
      }

      const { uploadUrl } = await urlRes.json();
      console.log('STEP 1 OK. Upload URL:', uploadUrl.substring(0, 80) + '...');

      // 2. Subir directo a S3
      flash('Paso 2: Subiendo imagen a S3...', 'info', 0);
      console.log('STEP 2: Uploading to S3...');

      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': file.type,
          'x-amz-server-side-encryption': 'AES256',
        },
        body: file,
      });

      console.log('STEP 2 response status:', putRes.status);

      if (!putRes.ok) throw new Error(`Error al subir a S3 (HTTP ${putRes.status})`);

      flash('Subida completa', 'success');
      await fetchImages();
    } catch (err) {
      console.error('UPLOAD ERROR:', err.message, err.name, err.stack);
      flash(err.message, 'error');
    }
  };

  // Eliminar imagen
  const handleDelete = async (key) => {
    try {
      flash('Eliminando imagen...', 'info', 0);
      const res = await fetch(`${API}/api/images/${encodeURIComponent(key)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Error al eliminar imagen');
      flash('Imagen eliminada', 'success');
      await fetchImages();
    } catch (err) {
      flash(err.message, 'error');
    }
  };

  return (
    <div className="app">
      <header>
        <h1>S3 Image Gallery</h1>
        <p>Sube, visualiza y elimina imágenes con presigned URLs</p>
      </header>

      <UploadForm onUpload={handleUpload} />

      {message && <div className={`message ${message.type}`}>{message.text}</div>}

      <div style={{ marginTop: '1.5rem' }}>
        <Gallery
          images={images}
          loading={loading}
          onDelete={handleDelete}
          onRefresh={fetchImages}
        />
      </div>
    </div>
  );
}
