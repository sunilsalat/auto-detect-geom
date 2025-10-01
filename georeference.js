const fs = require('fs');
const { Pool } = require('pg');

// Read control points from config
const config = JSON.parse(fs.readFileSync('./transform-config.json', 'utf8'));

// PostgreSQL connection
const pool = new Pool({
  host: 'localhost',
  port: 5432,
  database: 'rtls',
  user: 'postgres',
  password: 'postgres',
});

/**
 * Calculate affine transformation parameters from control points
 * Using direct solve for 3 control points
 * 
 * Transformation: 
 * lon = a*x + b*y + c
 * lat = d*x + e*y + f
 */
function calculateAffineTransform(controlPoints) {
  const n = controlPoints.length;
  
  if (n < 3) {
    throw new Error('Need at least 3 control points for transformation');
  }
  
  const cp = controlPoints;
  
  // Set up matrices for solving the system
  // [x1 y1 1] [a]   [lon1]
  // [x2 y2 1] [b] = [lon2]
  // [x3 y3 1] [c]   [lon3]
  
  const x1 = cp[0].cadX, y1 = cp[0].cadY, lon1 = cp[0].lon, lat1 = cp[0].lat;
  const x2 = cp[1].cadX, y2 = cp[1].cadY, lon2 = cp[1].lon, lat2 = cp[1].lat;
  const x3 = cp[2].cadX, y3 = cp[2].cadY, lon3 = cp[2].lon, lat3 = cp[2].lat;
  
  // Calculate determinant of coefficient matrix [x y 1]
  const det = x1*(y2 - y3) - y1*(x2 - x3) + (x2*y3 - x3*y2);
  
  if (Math.abs(det) < 1e-10) {
    throw new Error('Control points are collinear - cannot compute transformation');
  }
  
  // Solve for longitude transformation: lon = a*x + b*y + c using Cramer's rule
  const detA_lon = lon1*(y2 - y3) - y1*(lon2 - lon3) + (lon2*y3 - lon3*y2);
  const detB_lon = x1*(lon2 - lon3) - lon1*(x2 - x3) + (x2*lon3 - x3*lon2);
  const detC_lon = x1*(y2*lon3 - y3*lon2) - y1*(x2*lon3 - x3*lon2) + (x2*y3 - x3*y2)*lon1;
  
  const a = detA_lon / det;
  const b = detB_lon / det;
  const c = detC_lon / det;
  
  // Solve for latitude transformation: lat = d*x + e*y + f using Cramer's rule
  const detA_lat = lat1*(y2 - y3) - y1*(lat2 - lat3) + (lat2*y3 - lat3*y2);
  const detB_lat = x1*(lat2 - lat3) - lat1*(x2 - x3) + (x2*lat3 - x3*lat2);
  const detC_lat = x1*(y2*lat3 - y3*lat2) - y1*(x2*lat3 - x3*lat2) + (x2*y3 - x3*y2)*lat1;
  
  const d = detA_lat / det;
  const e = detB_lat / det;
  const f = detC_lat / det;
  
  return { a, b, c, d, e, f };
}

/**
 * Apply affine transformation to PostGIS geometries
 */
async function transformGeometries(table, transform) {
  const { a, b, c, d, e, f } = transform;
  
  console.log(`\nTransforming table: ${table}`);
  console.log(`Parameters: a=${a.toFixed(10)}, b=${b.toFixed(10)}, c=${c.toFixed(6)}`);
  console.log(`            d=${d.toFixed(10)}, e=${e.toFixed(10)}, f=${f.toFixed(6)}`);
  
  // SQL to apply affine transformation
  // PostGIS ST_Affine(geom, a, b, d, e, xoff, yoff) transforms as:
  // X' = a*X + b*Y + xoff
  // Y' = d*X + e*Y + yoff
  const sql = `
    UPDATE ${table}
    SET geom = ST_SetSRID(
      ST_Affine(geom, ${a}, ${b}, ${d}, ${e}, ${c}, ${f}),
      4326
    )
  `;
  
  try {
    const result = await pool.query(sql);
    console.log(`✅ Transformed ${result.rowCount} rows in ${table}`);
  } catch (err) {
    console.error(`❌ Error transforming ${table}:`, err.message);
  }
}

/**
 * Main function
 */
async function main() {
  try {
    console.log('🗺️  Starting Georeferencing Process...\n');
    
    console.log('Control Points:');
    config.controlPoints.forEach((cp, idx) => {
      console.log(`  ${idx + 1}. ${cp.name}`);
      console.log(`     CAD: (${cp.cadX}, ${cp.cadY}) -> Real: (${cp.lat}, ${cp.lon})`);
    });
    
    // Calculate transformation parameters
    console.log('\n📐 Calculating transformation parameters...');
    const transform = calculateAffineTransform(config.controlPoints);
    
    console.log('\nTransformation Matrix:');
    console.log(`  lon = ${transform.a.toFixed(8)}*x + ${transform.b.toFixed(8)}*y + ${transform.c.toFixed(8)}`);
    console.log(`  lat = ${transform.d.toFixed(8)}*x + ${transform.e.toFixed(8)}*y + ${transform.f.toFixed(8)}`);
    
    // Verify transformation with control points
    console.log('\n✓ Verification (applying to control points):');
    config.controlPoints.forEach((cp, idx) => {
      const calcLon = transform.a * cp.cadX + transform.b * cp.cadY + transform.c;
      const calcLat = transform.d * cp.cadX + transform.e * cp.cadY + transform.f;
      const errorLon = Math.abs(calcLon - cp.lon);
      const errorLat = Math.abs(calcLat - cp.lat);
      console.log(`  Point ${idx + 1}: Calculated (${calcLat.toFixed(6)}, ${calcLon.toFixed(6)})`);
      console.log(`           Expected (${cp.lat.toFixed(6)}, ${cp.lon.toFixed(6)})`);
      console.log(`           Error: ${(errorLat * 111000).toFixed(2)}m lat, ${(errorLon * 111000 * Math.cos(cp.lat * Math.PI / 180)).toFixed(2)}m lon`);
    });
    
    // Apply transformation to all tables
    console.log('\n🔄 Applying transformation to database...');
    await transformGeometries('facilities', transform);
    await transformGeometries('floor_maps', transform);
    await transformGeometries('zones', transform);
    
    // Show sample of transformed data
    console.log('\n📊 Sample of transformed data:');
    const sample = await pool.query(`
      SELECT 'facilities' as table_name, ST_AsText(ST_Centroid(geom)) as centroid
      FROM facilities
      LIMIT 1
    `);
    console.log(`  Facilities centroid: ${sample.rows[0]?.centroid}`);
    
    console.log('\n✅ Georeferencing complete!');
    console.log('🗺️  Your geometries are now in real-world coordinates (EPSG:4326)');
    
  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await pool.end();
  }
}

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = { calculateAffineTransform };

