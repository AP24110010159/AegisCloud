from database import test_database_connection

try:
    test_database_connection()
    print("AegisCloud database connection successful!")
except Exception as error:
    print("Database connection failed:")
    print(error)
