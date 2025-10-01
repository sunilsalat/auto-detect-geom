# Georeferencing DXF Data

This guide explains how to transform your CAD coordinates to real-world geographic coordinates.

## Problem

Your DXF file contains geometries in local CAD coordinates (e.g., 0-150 on X-axis, 0-100 on Y-axis), but you need them in real-world latitude/longitude coordinates to display on a map.

## Solution: Control Point Transformation

Use **3 or more reference points** (control points) where you know both:
- The CAD coordinates (X, Y)
- The real-world coordinates (Latitude, Longitude)

The system will calculate an affine transformation to convert all your geometries.

## How to Use

### Step 1: Identify Control Points

Find 3 identifiable points in your CAD drawing where you know the real-world coordinates. For example:
- Building corners
- Property boundary markers
- Known landmarks
- GPS-surveyed points

**Best practices:**
- Use points spread across your drawing (not in a line)
- Use points at the extremes (corners) when possible
- More points = better accuracy (minimum 3 required)

### Step 2: Edit `transform-config.json`

Update the file with your control points:

```json
{
  "description": "Georeferencing control points",
  "controlPoints": [
    {
      "name": "Southwest Corner",
      "cadX": 0,
      "cadY": 0,
      "lat": 28.5355,
      "lon": 77.3910
    },
    {
      "name": "Northwest Corner",
      "cadX": 0,
      "cadY": 100,
      "lat": 28.5365,
      "lon": 77.3910
    },
    {
      "name": "Northeast Corner",
      "cadX": 150,
      "cadY": 100,
      "lat": 28.5365,
      "lon": 77.3930
    }
  ],
  "sourceCRS": "LOCAL",
  "targetCRS": "EPSG:4326"
}
```

**Fields:**
- `name`: Description of the point (for your reference)
- `cadX`, `cadY`: Coordinates in your DXF file
- `lat`: Real-world latitude (decimal degrees)
- `lon`: Real-world longitude (decimal degrees)

### Step 3: Run the Transformation

```bash
npm run georeference
```

This will:
1. ✅ Calculate the transformation parameters
2. ✅ Verify accuracy using your control points
3. ✅ Transform all geometries in the database
4. ✅ Set the coordinate system to EPSG:4326 (WGS84)

### Step 4: Restart Your Server

```bash
npm start
```

Now when you open http://localhost:3000, your geometries will appear in their correct real-world locations!

## How It Works

The system uses an **Affine Transformation**:

```
longitude = a + b*x + c*y
latitude  = d + e*x + f*y
```

Where (x, y) are your CAD coordinates and the parameters (a, b, c, d, e, f) are calculated from your control points.

This transformation handles:
- ✅ Translation (shifting)
- ✅ Rotation (if your CAD drawing is rotated relative to north)
- ✅ Scaling (if your CAD units don't match geographic scale)
- ✅ Skewing (for non-perpendicular axes)

## Getting Control Points

### Method 1: Google Maps
1. Find your facility on Google Maps
2. Right-click on a point → "What's here?"
3. Copy the latitude and longitude
4. Match this to the same point in your CAD drawing

### Method 2: GPS Device
1. Walk to the physical location
2. Record GPS coordinates
3. Match to CAD drawing

### Method 3: Existing Survey Data
- Use land survey coordinates
- Convert from local survey system if needed

## Example Workflow

```bash
# 1. Import DXF data (already done)
docker-compose run --rm gdal-import

# 2. Edit transform-config.json with your control points
nano transform-config.json

# 3. Apply georeferencing
npm run georeference

# 4. View results
npm start
# Open http://localhost:3000
```

## Troubleshooting

**Error: "Control points are collinear"**
- Your 3 points are in a straight line
- Add a point that's not on the same line

**High error values in verification**
- Check your control points are correct
- Verify lat/lon order (not lon/lat)
- Ensure CAD coordinates match exactly

**Map shows geometries in wrong location**
- Verify your control points
- Check if you need more control points for better accuracy
- Ensure latitude/longitude values are in decimal degrees

## Re-importing Data

If you re-import your DXF file, you'll need to run georeferencing again:

```bash
docker-compose run --rm gdal-import
npm run georeference
```

