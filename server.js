const express = require('express');
const { Pool } = require('pg');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.static('.'));

// PostgreSQL connection
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'rtls',
  user: 'postgres',
  password: 'postgres',
});

// API endpoint to get all geometries as GeoJSON
app.get('/api/geojson', async (req, res) => {
  try {
    const query = `
      SELECT 'facility' as type, layer, ST_AsGeoJSON(geom)::json as geometry FROM facilities
      UNION ALL
      SELECT 'floormap' as type, layer, ST_AsGeoJSON(geom)::json as geometry FROM floor_maps
      UNION ALL
      SELECT 'zone' as type, layer, ST_AsGeoJSON(geom)::json as geometry FROM zones
    `;
    
    const result = await pool.query(query);
    
    const geojson = {
      type: 'FeatureCollection',
      features: result.rows.map(row => ({
        type: 'Feature',
        properties: {
          type: row.type,
          layer: row.layer
        },
        geometry: row.geometry
      }))
    };
    
    res.json(geojson);
  } catch (err) {
    console.error('Error fetching data:', err);
    res.status(500).json({ error: err.message });
  }
});

// API endpoint to get geometries by type
app.get('/api/geojson/:type', async (req, res) => {
  try {
    const { type } = req.params;
    let table;
    
    switch(type) {
      case 'facility':
        table = 'facilities';
        break;
      case 'floormap':
        table = 'floor_maps';
        break;
      case 'zone':
        table = 'zones';
        break;
      default:
        return res.status(400).json({ error: 'Invalid type' });
    }
    
    const query = `SELECT layer, ST_AsGeoJSON(geom)::json as geometry FROM ${table}`;
    const result = await pool.query(query);
    
    const geojson = {
      type: 'FeatureCollection',
      features: result.rows.map(row => ({
        type: 'Feature',
        properties: {
          type: type,
          layer: row.layer
        },
        geometry: row.geometry
      }))
    };
    
    res.json(geojson);
  } catch (err) {
    console.error('Error fetching data:', err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});

