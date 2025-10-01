# DXF to PostGIS Import Process Explained

## Overview
This document explains how the `import.sh` script converts AutoCAD DXF files into PostGIS geometries stored in PostgreSQL.

## 🏗️ The Complete Pipeline

```
┌─────────────────────┐
│   AutoCAD DXF File  │
│  (facility.dxf)     │
└──────────┬──────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│  Step 1: GDAL/OGR Reads DXF                      │
│  - Parses DXF ASCII format                       │
│  - Groups all entities into single 'entities'    │
│    layer                                         │
│  - AutoCAD layer names → 'Layer' attribute       │
└──────────┬───────────────────────────────────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│  Step 2: SQL Filtering                           │
│  SELECT * FROM entities WHERE Layer = 'facility' │
│  - Filters geometries by AutoCAD layer           │
└──────────┬───────────────────────────────────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│  Step 3: ogr2ogr Converts to PostGIS             │
│  - LWPOLYLINE → LINESTRING geometry              │
│  - Coordinates converted to WKT/WKB              │
│  - Creates table with geometry column            │
└──────────┬───────────────────────────────────────┘
           │
           ▼
┌──────────────────────────────────────────────────┐
│  Step 4: Store in PostgreSQL                     │
│  Table: facilities                               │
│  Columns: ogc_fid, layer, geom (geometry)        │
└──────────────────────────────────────────────────┘
```

---

## 📝 Step-by-Step Breakdown

### **Step 1: DXF File Structure**

A DXF file is a plain text format with group codes. Example:

```dxf
0
LWPOLYLINE        ← Entity type
8
facility          ← Group code 8 = Layer name
90
5                 ← Number of vertices
10
0                 ← X coordinate
20
0                 ← Y coordinate
10
0                 ← Next X coordinate
20
100               ← Next Y coordinate
...
```

**Key Group Codes:**
- `0` = Start of entity
- `8` = Layer name
- `10` = X coordinate
- `20` = Y coordinate
- `LWPOLYLINE` = Lightweight Polyline (line/polygon)

---

### **Step 2: How GDAL/OGR Reads DXF**

When GDAL opens a DXF file, it:

1. **Creates a single layer called "entities"**
   - Unlike GeoJSON/Shapefile with multiple layers
   - ALL geometries go into this one layer

2. **Converts AutoCAD entities to OGR geometries:**
   ```
   LWPOLYLINE → LINESTRING
   POLYLINE   → LINESTRING or POLYGON
   POINT      → POINT
   CIRCLE     → LINESTRING (approximated)
   ARC        → LINESTRING (approximated)
   ```

3. **Stores AutoCAD attributes as fields:**
   - `Layer` (String) = Original AutoCAD layer name
   - `EntityHandle` (String) = Unique entity ID
   - `Text` (String) = Text content (if text entity)
   - `SubClasses` (String) = Entity subclass
   - `Linetype` (String) = Line type

Example of what GDAL sees:
```
Layer name: entities
Feature 0:
  Layer (String) = facility
  EntityHandle (String) = 1A
  geometry: LINESTRING(0 0, 0 100, 150 100, 150 0, 0 0)

Feature 1:
  Layer (String) = floormap
  EntityHandle (String) = 1B
  geometry: LINESTRING(10 10, 40 40)
```

---

### **Step 3: The ogr2ogr Command Breakdown**

Let's dissect this command from `import.sh`:

```bash
ogr2ogr -f "PostgreSQL" "$PG_CONN" \
    "$file" \
    -nln "$table" \
    -lco GEOMETRY_NAME=geom \
    -sql "SELECT * FROM entities WHERE Layer = '$layer'"
```

**Each parameter explained:**

#### `-f "PostgreSQL"`
- **Format**: Output driver
- **Action**: Convert to PostgreSQL format
- Uses PostGIS extension for geometry storage

#### `$PG_CONN`
- **Destination**: Database connection string
- **Example**: `"PG:host=postgres dbname=rtls user=postgres password=postgres"`
- Connects to PostgreSQL container

#### `$file`
- **Source**: Input DXF file path
- **Example**: `/data/facility.dxf`

#### `-nln "$table"`
- **New Layer Name**: Name of the table to create
- **Example**: `-nln facilities` creates table named `facilities`
- Without this, table would be named "entities" (confusing!)

#### `-lco GEOMETRY_NAME=geom`
- **Layer Creation Option**: Name the geometry column
- **Result**: Geometry column is called `geom` instead of default `wkb_geometry`
- Makes queries cleaner: `SELECT geom FROM facilities`

#### `-sql "SELECT * FROM entities WHERE Layer = '$layer'"`
- **SQL Query**: Filter which features to import
- **Example**: `WHERE Layer = 'facility'` gets only facility layer
- This is the KEY to splitting AutoCAD layers into separate tables!

---

### **Step 4: What Gets Created in PostgreSQL**

After running ogr2ogr, you get a table like this:

```sql
CREATE TABLE facilities (
    ogc_fid SERIAL PRIMARY KEY,        -- Auto-increment ID
    layer VARCHAR,                      -- Original AutoCAD layer name
    paperspace INTEGER,                 -- DXF attribute (0 = modelspace)
    subclasses VARCHAR,                 -- Entity subclass
    linetype VARCHAR,                   -- Line type (CONTINUOUS, etc)
    entityhandle VARCHAR,               -- Unique entity ID from DXF
    text VARCHAR,                       -- Text content (if any)
    geom GEOMETRY(GEOMETRY, 0)         -- The actual geometry!
);
```

**The `geom` column** stores the geometry in PostGIS binary format (EWKB):
- Internally stored as binary
- Can be queried with PostGIS functions
- Indexed with spatial indexes (GIST)

Example row:
```
ogc_fid | layer    | geom (WKT representation)
--------|----------|------------------------------------
   1    | facility | LINESTRING(0 0, 0 100, 150 100, 150 0, 0 0)
```

---

## 🔍 The SQL Filter Magic

The key insight is this SQL query:

```sql
SELECT * FROM entities WHERE Layer = 'facility'
```

**What happens:**

1. **GDAL reads entire DXF** into memory as "entities" layer
2. **SQL filters** by the `Layer` attribute
3. **Only matching features** are imported to PostgreSQL
4. **Separate ogr2ogr runs** for each AutoCAD layer → separate tables

**Why this works:**
- DXF driver exposes layer names as an attribute field
- SQL can filter on attributes before import
- Each filtered subset goes to its own table

---

## 📊 Geometry Storage Format

When a LINESTRING is stored in PostGIS:

**Input (DXF coordinates):**
```
X: 0, Y: 0
X: 0, Y: 100
X: 150, Y: 100
X: 150, Y: 0
X: 0, Y: 0
```

**Stored as WKB (Well-Known Binary):**
```
01 02 00 00 00     -- Geometry type: LineString
05 00 00 00        -- Number of points: 5
00 00 00 00 00 00 00 00  00 00 00 00 00 00 00 00  -- Point 1 (0, 0)
00 00 00 00 00 00 00 00  00 00 00 00 00 00 59 40  -- Point 2 (0, 100)
...
```

**Retrieved as WKT (Well-Known Text):**
```sql
SELECT ST_AsText(geom) FROM facilities;
-- Returns: LINESTRING(0 0, 0 100, 150 100, 150 0, 0 0)
```

**Retrieved as GeoJSON (for web):**
```sql
SELECT ST_AsGeoJSON(geom) FROM facilities;
-- Returns: {"type":"LineString","coordinates":[[0,0],[0,100],[150,100],[150,0],[0,0]]}
```

---

## 🔄 The Complete Import Loop

Let's trace what happens when you run `docker-compose run --rm gdal-import`:

```bash
# Script starts
#!/bin/sh
set -e  # Exit on any error

# 1. Install PostgreSQL client tools
apk add --no-cache postgresql-client

# 2. Wait for PostgreSQL to be ready
until pg_isready -h postgres -U postgres; do
  sleep 2
done

# 3. Process each DXF file
for file in /data/*.dxf; do
  
  # 4. Import facility layer
  ogr2ogr -f "PostgreSQL" \
      "PG:host=postgres dbname=rtls user=postgres password=postgres" \
      "/data/facility.dxf" \
      -nln "facilities" \
      -lco GEOMETRY_NAME=geom \
      -sql "SELECT * FROM entities WHERE Layer = 'facility'"
  # Creates table: facilities (1 feature)
  
  # 5. Import floormap layer
  ogr2ogr -f "PostgreSQL" \
      "PG:host=postgres dbname=rtls user=postgres password=postgres" \
      "/data/facility.dxf" \
      -nln "floor_maps" \
      -lco GEOMETRY_NAME=geom \
      -sql "SELECT * FROM entities WHERE Layer = 'floormap'"
  # Creates table: floor_maps (2 features)
  
  # 6. Import zone layer
  ogr2ogr -f "PostgreSQL" \
      "PG:host=postgres dbname=rtls user=postgres password=postgres" \
      "/data/facility.dxf" \
      -nln "zones" \
      -lco GEOMETRY_NAME=geom \
      -sql "SELECT * FROM entities WHERE Layer = 'zone'"
  # Creates table: zones (4 features)
  
done
```

**Result:**
```
Database: rtls
├── Table: facilities (1 row)
├── Table: floor_maps (2 rows)
└── Table: zones (4 rows)
```

---

## 🎯 Key Concepts Summary

### 1. **DXF Driver Behavior**
- Creates single "entities" layer
- AutoCAD layer name → `Layer` attribute
- All geometry types supported

### 2. **Coordinate System**
- DXF uses local CAD coordinates (no CRS)
- Stored as-is initially (SRID 0)
- Georeferencing adds real-world CRS (EPSG:4326)

### 3. **Geometry Types**
- LWPOLYLINE typically becomes LINESTRING
- Closed polylines become LINESTRING (not POLYGON)
- Use ST_MakePolygon() to convert if needed

### 4. **ogr2ogr Power**
- Reads 80+ formats (DXF, DWG, GeoJSON, Shapefile, etc.)
- Direct format conversion without intermediate files
- SQL filtering during import
- Automatic schema creation

### 5. **PostGIS Storage**
- Binary storage (WKB) for efficiency
- Spatial indexes for fast queries
- Rich function library (ST_*)
- Standards-compliant (OGC)

---

## 🛠️ Verify the Import

You can inspect the imported data:

```bash
# See what GDAL reads from DXF
ogrinfo /data/facility.dxf

# See detailed layer info
ogrinfo -al /data/facility.dxf

# Check what's in PostgreSQL
psql -U postgres -d rtls -c "\dt"  # List tables
psql -U postgres -d rtls -c "SELECT COUNT(*) FROM facilities;"
psql -U postgres -d rtls -c "SELECT ST_AsText(geom) FROM facilities;"
```

---

## 📚 Additional Resources

- **GDAL DXF Driver**: https://gdal.org/drivers/vector/dxf.html
- **ogr2ogr Manual**: https://gdal.org/programs/ogr2ogr.html
- **PostGIS Geometry**: https://postgis.net/docs/geometry.html
- **DXF Format Spec**: AutoCAD DXF Reference (Autodesk)

---

## ⚡ Performance Notes

**For large DXF files:**

1. **Batch import** - Process multiple layers in one command
2. **Create indexes** - Add spatial indexes after import
3. **Simplify geometries** - Use ST_Simplify() for complex polylines
4. **Filter early** - Use SQL WHERE to reduce data transfer

Example optimized import:
```bash
ogr2ogr -f PostgreSQL "$PG_CONN" "$file" \
    -nln "$table" \
    -lco GEOMETRY_NAME=geom \
    -lco SPATIAL_INDEX=GIST \
    -sql "SELECT * FROM entities WHERE Layer = '$layer' AND ST_IsValid(geometry)"
```

