from database import engine, Base
import models

Base.metadata.create_all(bind=engine)

print("AegisCloud database tables created successfully!")

for table in Base.metadata.sorted_tables:
    print("Created table:", table.name)
