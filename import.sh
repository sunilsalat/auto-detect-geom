#!/bin/sh
set -e

# Install PostgreSQL client (pg_isready)
apk add --no-cache postgresql-client

# Postgres connection
PG_CONN="PG:host=postgres dbname=rtls user=postgres password=postgres"

echo "Waiting for Postgres to start..."
until pg_isready -h postgres -U postgres; do
  echo "Postgres not ready yet, waiting 2s..."
  sleep 2
done
echo "Postgres is ready!"

# Define DXF/GeoJSON layers and corresponding table names
layers="facility floormap zone"
tables="facilities floor_maps zones"

# Loop through all DXF files in /data
for file in /data/*.dxf; do
  [ -e "$file" ] || continue
  echo "-------------------------------------------------"
  echo "Processing DXF file: $file"

  idx=1
  for layer in $layers; do
    # Get corresponding table name
    table=$(echo $tables | cut -d' ' -f$idx)
    echo "Importing layer '$layer' into table '$table'..."

    # Run ogr2ogr import - DXF files have a single 'entities' layer
    # Filter by the Layer attribute using WHERE clause
    if ogr2ogr -f "PostgreSQL" "$PG_CONN" \
        "$file" \
        -nln "$table" \
        -lco GEOMETRY_NAME=geom \
        -sql "SELECT * FROM entities WHERE Layer = '$layer'"; then
      echo "✅ Layer '$layer' imported successfully!"
    else
      echo "⚠️ Layer '$layer' import failed for $file"
    fi

    idx=$((idx + 1))
  done
done

# Loop through all GeoJSON files in /data
for file in /data/*.geojson; do
  [ -e "$file" ] || continue
  echo "-------------------------------------------------"
  echo "Processing GeoJSON file: $file"

  idx=1
  for layer in $layers; do
    # Get corresponding table name
    table=$(echo $tables | cut -d' ' -f$idx)
    echo "Importing layer '$layer' into table '$table'..."

    # Run ogr2ogr import for GeoJSON
    if ogr2ogr -f "PostgreSQL" "$PG_CONN" \
        "$file" \
        -nln "$table" \
        -lco GEOMETRY_NAME=geom \
        -sql "SELECT * FROM $layer"; then
      echo "✅ Layer '$layer' imported successfully!"
    else
      echo "⚠️ Layer '$layer' not found in $file"
    fi

    idx=$((idx + 1))
  done
done

echo "-------------------------------------------------"
echo "All files processed!"
