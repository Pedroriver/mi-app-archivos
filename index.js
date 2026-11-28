require('dotenv').config();
const express = require('express');
const { Pool } = require('pg');
const path = require('path');
const multer = require('multer'); // <-- NUEVO
const cloudinary = require('cloudinary').v2; // <-- NUEVO

const app = express();
const port = process.env.PORT || 3000;

// Configurar conexión a PostgreSQL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false } // Necesario para Render
});

// Middleware para procesar JSON y formularios
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Servir archivos estáticos de la carpeta public
app.use(express.static(path.join(__dirname, 'public')));

// Configurar Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// Configurar Multer (para recibir archivos en memoria)
const upload = multer({ storage: multer.memoryStorage() });

// Crear la tabla automáticamente al iniciar
async function initDB() {
  const query = `
    CREATE TABLE IF NOT EXISTS archivos (
      id SERIAL PRIMARY KEY,
      titulo VARCHAR(100) NOT NULL,
      descripcion TEXT,
      foto_url TEXT,
      libro_url TEXT,
      creado TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;
  try {
    await pool.query(query);
    console.log("Tabla 'archivos' lista en la base de datos.");
  } catch (err) {
    console.error("Error creando la tabla:", err);
  }
}
initDB();

// Ruta principal: Muestra el cartel
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'cartel.html'));
});

// Ruta para el formulario
app.get('/formulario', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Ruta de prueba para saber que el servidor y la base de datos funcionan
app.get('/api/estado', async (req, res) => {
  try {
    const resultado = await pool.query('SELECT NOW()');
    res.json({ mensaje: 'Todo OK', hora: resultado.rows[0].now });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo conectar a la base de datos' });
  }
});

// Ruta para procesar la subida de archivos
app.post('/api/subir', upload.fields([{ name: 'foto', maxCount: 1 }, { name: 'libro', maxCount: 1 }]), async (req, res) => {
  try {
    const { titulo, descripcion } = req.body;
    let foto_url = null;
    let libro_url = null;

    // Subir la foto a Cloudinary
    if (req.files && req.files['foto']) {
      const foto = req.files['foto'][0];
      const resultado = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream((error, result) => {
          if (error) reject(error);
          else resolve(result);
        });
        stream.end(foto.buffer);
      });
      foto_url = resultado.secure_url;
    }

    // Guardar el libro en local (por ahora)
    if (req.files && req.files['libro']) {
      const libro = req.files['libro'][0];
      const nombreArchivo = Date.now() + '_' + libro.originalname;
      const rutaGuardado = path.join(__dirname, 'public/uploads', nombreArchivo);
      require('fs').writeFileSync(rutaGuardado, libro.buffer);
      libro_url = '/uploads/' + nombreArchivo;
    }

    // Guardar en PostgreSQL
    await pool.query(
      'INSERT INTO archivos (titulo, descripcion, foto_url, libro_url) VALUES ($1, $2, $3, $4)',
      [titulo, descripcion, foto_url, libro_url]
    );

    res.send('<h1>¡Archivo subido con éxito! <a href="/formulario">Volver</a></h1>');
  } catch (error) {
    console.error(error);
    res.status(500).send('Error al subir los archivos.');
  }
});

// Iniciar el servidor
app.listen(port, () => {
  console.log(`Servidor escuchando en http://localhost:${port}`);
});
