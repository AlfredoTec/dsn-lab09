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

  // Subir imagen (vía backend con validación de magic bytes y antivirus)
  const handleUpload = async (file) => {
    try {
      flash('Subiendo imagen al servidor...', 'info', 0);
      console.log('Uploading file via backend:', file.name, file.size);

      const formData = new FormData();
      formData.append('image', file);

      const res = await fetch(`${API}/api/upload`, {
        method: 'POST',
        body: formData,
      });

      console.log('Upload response status:', res.status);

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Error al subir imagen');
      }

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
