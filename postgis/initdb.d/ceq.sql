CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;
COMMENT ON EXTENSION postgis IS 'Postgis Geographic Package';

drop schema if exists ceq cascade;
create schema ceq;

CREATE OR REPLACE FUNCTION ceq.b4_to_hex(b4_str TEXT)
  RETURNS TEXT AS $$
  DECLARE
      hex_result TEXT := '';
      h INTEGER;
      l INTEGER;
      i INTEGER := 1;
  BEGIN
      -- Process in pairs to maintain 4-bit alignment (2 base-4 digits = 1 hex digit)
--  RAISE NOTICE 'b4_str=%',b4_str;
      WHILE i < length(b4_str) LOOP
          h := substring(b4_str FROM i FOR 1)::INTEGER;
          l := substring(b4_str FROM i + 1 FOR 1)::INTEGER;

          -- (h << 2) | l
          hex_result := hex_result || to_hex((h << 2) | l);
          i := i + 2;
      END LOOP;

      -- Append leftover digit with a dot separator
      IF i = length(b4_str) THEN
          hex_result := hex_result || '.' || substring(b4_str FROM i FOR 1);
      END IF;

      RETURN hex_result;
  END;
  $$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION ceq.center2ceq(p GEOMETRY,max_allowed_zoom integer default 15)
    RETURNS TABLE(ceq TEXT, center GEOMETRY, bbox BOX2D, zoom_level INTEGER) AS $$
    DECLARE
        cx FLOAT8; cy FLOAT8;
        prefix INTEGER := 0;
        res INTEGER := 10-max_allowed_zoom;
        zoom_level INTEGER = max_allowed_zoom;
        i_x BIGINT; i_y BIGINT;
        b4_str TEXT := '';
        half_box FLOAT8;
    BEGIN
        -- 1. Validation
        IF ST_GeometryType(p) != 'ST_Point' THEN
            RAISE EXCEPTION 'Invalid Geometry: Expected ST_Point, received %', ST_GeometryType(p);
        END IF;
        IF ST_SRID(p) != 3310 AND ST_SRID(p) != 0 THEN
            RAISE EXCEPTION 'Invalid SRID: % is not supported. Use EPSG:3310.', ST_SRID(p);
        END IF;


            -- 3. Bounds Check in CEQ space
      cx := ABS(ST_X(p)/1000);
      cy := ABS(ST_Y(p)/1000);
        IF cx > 1024 OR cy > 1024 THEN
          RAISE EXCEPTION '(%,%) not center (out of range)',ST_X(p),ST_Y(p);
        END IF;

        -- 2. Special Case: Origin (Root Level)
        IF cx = 0 AND cy = 0 THEN
            RETURN QUERY SELECT
                '7'::text,
                ST_SetSRID(p, 3310),
                ST_SetSRID(ST_MakeEnvelope(-1024, -1024, 1024, 1024, 3310), 3310)::box2d,
                -1; -- 2^(10-(-1)11 = 2024
            RETURN;
        END IF;

      -- convert to integers version of minimum resolution
      cx := cx/2^(res);
      cy := cy/2^(res);
      i_x := FLOOR(cx)::bigint;
      i_y := FLOOR(cy)::bigint;

      if cx != i_x OR cy != i_y THEN
          RAISE EXCEPTION '(%,%) not center (no valid zoom_level)',ST_X(p),ST_Y(p);
      END IF;

        -- 5. Find centerpoint resolution (odd values) x=(2n+1)2^res
        WHILE (i_x & 1) = 0 AND (i_y & 1) = 0 LOOP
            i_x := i_x >> 1;
            i_y := i_y >> 1;
          res := res + 1;
  	zoom_level := zoom_level - 1;
--  RAISE NOTICE '(i_x,_iy),(%,%) zoom_level=% res=%',i_x,i_y,zoom_level,res;
        END LOOP;

        IF (i_x & 1 = 0) OR (i_y & 1) = 0 THEN
          RAISE EXCEPTION '(%,%) not center for zoom_level,%',ST_X(p),ST_Y(p),zoom_level;
        END IF;

  res:=res+1;
  zoom_level:= zoom_level-1;
 --           i_x := i_x >> 1;
 --           i_y := i_y >> 1;
--  RAISE NOTICE '(cx,cy),(%,%)(ix,iy)(%,%) zoom_level=% res=%',cx,cy,i_x,i_y,zoom_level,res;

        -- 6. Interleave bits for CEQ string
        FOR n IN REVERSE zoom_level .. 1 LOOP
            b4_str := b4_str || (((i_y >> n) & 1) << 1 | ((i_x >> n) & 1))::text;
        END LOOP;

--  RAISE NOTICE '(cx,cy),(%,%) b4_str=%',cx,cy,b4_str;

        -- 7. Calculate Results
    IF ST_X(p) < 0 THEN prefix := prefix | 2; END IF;
    IF ST_Y(p) < 0 THEN prefix := prefix | 1; END IF;

        half_box := pow(2, res-1)*1000;
        ceq := prefix::text || ceq.b4_to_hex(b4_str);

        bbox := ST_SetSRID(ST_MakeEnvelope(
            st_x(p) - half_box , st_y(p) - half_box ,
            st_x(p) + half_box , st_y(p) + half_box ,
            3310
        ), 3310)::box2d;

        RETURN QUERY SELECT ceq, ST_SetSRID(p, 3310), bbox, zoom_level;
    END;
    $$ LANGUAGE plpgsql IMMUTABLE;

CREATE OR REPLACE FUNCTION ceq.bbox2ceq(input_val anyelement)
RETURNS TABLE(ceq TEXT, center GEOMETRY, bbox BOX2D, zoom_level INTEGER) AS $$
DECLARE
    center_pt GEOMETRY;
    res RECORD;
BEGIN
    IF pg_typeof(input_val) != 'box2d'::regtype THEN
        RAISE EXCEPTION 'Invalid Type: Expected box2d, received %', pg_typeof(input_val);
    END IF;

    center_pt := ST_SetSRID(ST_Point(
        (ST_XMax(input_val) + ST_XMin(input_val)) / 2.0,
        (ST_YMax(input_val) + ST_YMin(input_val)) / 2.0
    ), 3310);

    -- Strict check for squareness / srid
    IF (ST_XMax(input_val) - ST_XMin(input_val)) != (ST_YMax(input_val) - ST_YMin(input_val)) THEN
        RAISE EXCEPTION 'Provided box is not square.';
    END IF;
    IF ST_SRID(p) != 3310 AND ST_SRID(p) != 0 THEN
        RAISE EXCEPTION 'Invalid SRID: % is not supported. Use EPSG:3310.', ST_SRID(p);
    END IF;

    SELECT * INTO res FROM center2ceq(center_pt);

    -- Strict alignment check
    IF res.bbox != input_val THEN
        RAISE EXCEPTION 'Alignment Error: Box does not match hierarchical grid at 2^%', res.zoom_level;
    END IF;

    RETURN QUERY SELECT res.ceq, res.center, res.bbox, res.zoom_level;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Create an empty table with your attributes
  CREATE TABLE IF NOT EXISTS ceq.ceq (
  ceq text primary key,
  zoom_level integer
  );

  -- Use AddGeometryColumn to create a strict 3310 column
  -- Syntax: AddGeometryColumn(table_name, column_name, srid, type, dimension)
  SELECT AddGeometryColumn('ceq','ceq', 'bbox', 3310, 'POLYGON', 2);
  -- Use AddGeometryColumn to create a strict 3310 column
  -- Syntax: AddGeometryColumn(table_name, column_name, srid, type, dimension)
  SELECT AddGeometryColumn('ceq','ceq', 'center', 3310, 'POINT', 2);

  -- Populate the table
  INSERT INTO ceq.ceq (ceq,zoom_level,center,bbox)
with size as (select generate_series(10,8,-1) as sz),
i as (select sz,generate_series(1,(2^(10-sz))::integer) as i,generate_series(1,(2^(10-sz))::integer) as j from size),
b as (select sz,i,(i-1)*2^sz as min,i*2^sz as max,i*2^(sz)-2^(sz-1) as center from i),
q(quad,x,y) as (values (0,1,1),(1,1,-1),(2,-1,1),(3,-1,-1)),
c as (select i.sz,2^i.sz,quad,i.min*x xmin,j.min*y ymin,i.max*x xmax,j.max*y ymax,i.center*x as x,j.center*y as y from b as i, b as j,q where i.sz=j.sz
order by quad,sz desc,xmin,ymin),
ans as (select c.quad,c.sz,c.x,c.y,(ceq.center2ceq(st_makepoint(x*1000,y*1000))).* from c)
  select ceq,zoom_level,center,bbox from ans;
