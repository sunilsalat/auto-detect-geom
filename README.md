# RTLS Geometry Viewer

A simple POC to import DXF geometries into PostGIS and visualize them using Leaflet.

## Features

- 📦 Import DXF files with multiple layers into PostGIS
- 🗺️ Interactive map visualization using Leaflet
- 🎨 Color-coded layers (Facility, Floor Map, Zones)
- 👁️ Toggle layers on/off
- 📊 Real-time statistics

## Quick Start

### 1. Start PostgreSQL and Import Data

```bash
# Start PostgreSQL
docker-compose up -d postgres

# Wait a few seconds, then import DXF data
docker-compose run --rm gdal-import
```

### 2. Install Dependencies and Start Web Server

```bash
npm install
npm start
```

### 3. View in Browser

Open http://localhost:3000 in your browser.

## Project Structure

```
.
├── data/
│   └── facility.dxf          # DXF file with facility, floormap, zone layers
├── docker-compose.yml         # PostgreSQL/PostGIS setup
├── import.sh                  # Script to import DXF to PostGIS
├── server.js                  # Node.js backend API
├── index.html                 # Leaflet map viewer
└── package.json              # Node.js dependencies
```

## API Endpoints

- `GET /api/geojson` - Get all geometries as GeoJSON
- `GET /api/geojson/:type` - Get geometries by type (facility|floormap|zone)

## Database Tables

- `facilities` - Facility boundary geometries
- `floor_maps` - Floor map geometries
- `zones` - Zone geometries

## Technologies Used

- **Backend**: Node.js, Express, pg (PostgreSQL client)
- **Frontend**: Leaflet.js for mapping
- **Database**: PostgreSQL with PostGIS extension
- **Import**: GDAL/OGR for DXF to PostGIS conversion

