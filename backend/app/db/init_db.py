from app.db.session import get_engine
from app.models import Base


def init_db() -> None:
    Base.metadata.create_all(bind=get_engine())


if __name__ == "__main__":
    init_db()
