import { useState } from 'react';

export default function Gallery({ images, loading, onDelete, onRefresh }) {
  const [lightbox, setLightbox] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const handleDelete = async (key) => {
    if (!confirm('¿Eliminar esta imagen?')) return;
    setDeleting(key);
    try {
      await onDelete(key);
    } finally {
      setDeleting(null);
    }
  };

  const formatSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const extractName = (key) => {
    // originales/1716000000-abc123-filename.jpg → filename.jpg
    const parts = key.split('/').pop().split('-');
    return parts.length > 2 ? parts.slice(2).join('-') : parts.pop();
  };

  const formatDate = (iso) => {
    const d = new Date(iso);
    return d.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Skeleton loading
  if (loading) {
    return (
      <>
        <div className="gallery-header">
          <h2>Galería</h2>
        </div>
        <div className="gallery-grid">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton-card">
              <div className="skeleton-image" />
              <div className="skeleton-body">
                <div className="skeleton-text" />
                <div className="skeleton-btn" />
              </div>
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="gallery-header">
        <h2>Galería</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span className="gallery-count">{images.length} imagen{images.length !== 1 ? 'es' : ''}</span>
          <button
            className="btn"
            style={{ background: 'var(--surface)', border: '1px solid var(--border)', padding: '0.35rem 0.7rem', fontSize: '0.8rem' }}
            onClick={onRefresh}
            title="Refrescar galería"
          >
            &#x21bb;
          </button>
        </div>
      </div>

      {images.length === 0 ? (
        <div className="gallery-empty">
          <div className="empty-icon">{'\u{1F4F7}'}</div>
          <p>No hay imágenes aún. ¡Sube la primera!</p>
        </div>
      ) : (
        <div className="gallery-grid">
          {images.map((img) => (
            <div key={img.key} className="image-card">
              <div
                className="image-wrapper"
                onClick={() => setLightbox(img.url)}
                style={{ cursor: 'pointer' }}
              >
                <img src={img.url} alt={extractName(img.key)} loading="lazy" />
              </div>
              <div className="card-body">
                <div className="card-info">
                  <div className="filename" title={img.key}>{extractName(img.key)}</div>
                  <div className="meta">{formatSize(img.size)} · {formatDate(img.lastModified)}</div>
                </div>
                <button
                  className="btn btn-danger"
                  onClick={() => handleDelete(img.key)}
                  disabled={deleting === img.key}
                >
                  {deleting === img.key ? (
                    <span className="spinner" style={{ width: 14, height: 14 }} />
                  ) : (
                    'Eliminar'
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div className="lightbox-overlay" onClick={() => setLightbox(null)}>
          <img
            src={lightbox}
            alt="Vista previa"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
