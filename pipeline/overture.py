"""Вырезка слоёв Overture Maps (OSM + ML-контуры) по прямоугольнику."""
import duckdb,sys,time
theme,typ,sel,where,bbox,out=sys.argv[1:7]
x0,y0,x1,y1=map(float,bbox.split(','))
c=duckdb.connect()
c.execute("install httpfs;load httpfs;set s3_region='us-west-2';set threads=16;set memory_limit='3GB'")
t=time.time()
c.execute(f"""copy (select {sel} from read_parquet('s3://overturemaps-us-west-2/release/2026-12-16.0/theme={theme}/type={typ}/*',hive_partitioning=1)
where bbox.xmin<{x1} and bbox.xmax>{x0} and bbox.ymin<{y1} and bbox.ymax>{y0} {where}) to '{out}' (format parquet)""")
print(typ,c.execute(f"select count(*) from '{out}'").fetchone()[0],round(time.time()-t),'s')
