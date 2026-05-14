import { useState, useRef } from 'react';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

export default function UploadForm({ onUpload }) {
  const [file, setFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  const validate = (f) => {
    if (!ALLOWED_TYPES.includes(f.type)) {
      return 'Tipo de archivo no permitido. Solo JPEG, PNG y WebP.';
    }
    if (f.size > MAX_SIZE) {
      return `El archivo excede 5 MB (${(f.size / 1024 / 1024).toFixed(2)} MB).`;
    }
    return null;
  };

  const handleSelect = (f) => {
    setError(null);
    if (!f) return;
    const err = validate(f);
    if (err) {
      setError(err);
      setFile(null);
      return;
    }
    setFile(f);
  };

  const handleSubmit = async () => {
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    try {
      await onUpload(file);
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
    } catch {
      // errors handled by parent
    } finally {
      setUploading(false);
    }
  };

  const formatSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="upload-card">
      <h2>Subir imagen</h2>

      <div
        className={`drop-zone ${dragOver ? 'drag-over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const f = e.dataTransfer.files[0];
          handleSelect(f);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => handleSelect(e.target.files[0])}
        />
        <div className="drop-zone-icon">
          {file ? '\u{1F5BC}' : '\u{2601}'}
        </div>
        {file ? (
          <>
            <p className="file-name">{file.name}</p>
            <p>{formatSize(file.size)}</p>
          </>
        ) : (
          <p>Arrastra una imagen aquí o haz clic para seleccionar</p>
        )}
      </div>

      {error && <div className="message error" style={{ marginTop: '0.75rem' }}>{error}</div>}

      <div className="upload-actions">
        <button
          className="btn btn-primary"
          onClick={handleSubmit}
          disabled={!file || uploading}
        >
          {uploading ? (
            <>
              <span className="spinner" />
              Subiendo...
            </>
          ) : (
            'Subir imagen'
          )}
        </button>
        {file && !uploading && (
          <button
            className="btn"
            style={{ background: 'var(--bg)', border: '1px solid var(--border)' }}
            onClick={() => {
              setFile(null);
              setError(null);
              if (inputRef.current) inputRef.current.value = '';
            }}
          >
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}
