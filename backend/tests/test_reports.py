from datetime import date, datetime, timezone
from decimal import Decimal

import pytest
from app.database import Base
from app.models import (  # noqa: F401 — import rejestruje tabele w Base.metadata
    category,
    exchange_rate,
    household,
    household_invitation,
    household_member,
    receipt,
    receipt_item,
    recurring_subscription,
    refresh_token,
    settlement,
    transaction,
    transaction_split,
    user,
    user_profile,
)
from app.models.category import Category
from app.models.transaction import Transaction
from app.models.user import User
from app.models.user_profile import UserProfile
from app.routers import finances
from app.routers.auth import update_preferences
from app.schemas.auth import PreferencesUpdate
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

USER_ID = 7
OTHER_USER_ID = 8


class FakeDate(date):
  """Stała data „dzisiaj”, żeby pulpit i raport liczyły ten sam miesiąc."""

  @classmethod
  def today(cls):
    return cls(2026, 11, 15)


@pytest.fixture
def db(monkeypatch):
  monkeypatch.setattr(finances, "date", FakeDate)
  engine = create_engine("sqlite:///:memory:")
  Base.metadata.create_all(bind=engine)
  with Session(engine) as session:
    session.add_all([
        Category(id=1, name="Jedzenie", slug="jedzenie", color="#179a54", type="Expense"),
        Category(id=2, name="Transport", slug="transport", color=None, type="Expense"),
        Category(id=3, name="Pensja", slug="pensja", type="Income"),
    ])
    session.commit()
    yield session


def add_tx(db, amount, day, category_id=1, kind="Expense", user_id=USER_ID, month=11, deleted=False):
  db.add(Transaction(
      household_id=1,
      user_id=user_id,
      category_id=category_id,
      amount=Decimal(amount),
      base_amount=Decimal(amount),
      type=kind,
      transaction_date=date(2026, month, day),
      deleted_at=datetime(2026, 11, 1, tzinfo=timezone.utc) if deleted else None,
  ))


def test_reports_categories_match_dashboard_total(db):
  add_tx(db, "100.10", 3, category_id=1)
  add_tx(db, "49.95", 3, category_id=1)
  add_tx(db, "250.00", 10, category_id=2)
  add_tx(db, "5000.00", 1, category_id=3, kind="Income")  # przychód nie trafia do wykresu
  add_tx(db, "999.00", 5, deleted=True)  # usunięty wydatek
  add_tx(db, "77.00", 5, user_id=OTHER_USER_ID)  # wydatek innego użytkownika
  add_tx(db, "33.00", 20, month=10)  # inny miesiąc
  db.commit()

  current_user = User(id=USER_ID)
  report = finances.get_reports_data(month="2026-11", db=db, current_user=current_user)
  dashboard = finances.get_dashboard_data(db=db, current_user=current_user)

  assert report.total_expenses == pytest.approx(400.05)
  assert report.total_expenses == pytest.approx(dashboard.expenses)
  assert [c.id for c in report.categories] == ["transport", "jedzenie"]  # od największej sumy
  assert sum(c.amount for c in report.categories) == pytest.approx(report.total_expenses)
  assert report.categories[1].amount == pytest.approx(150.05)
  assert report.categories[0].color is None
  assert sum(c.share for c in report.categories) == pytest.approx(100, abs=0.2)
  # Wykres liniowy: suma dni równa sumie miesiąca
  assert sum(d.total_amount for d in report.daily_expenses) == pytest.approx(report.total_expenses)
  assert report.daily_expenses[2].total_amount == pytest.approx(150.05)


def test_reports_empty_month(db):
  report = finances.get_reports_data(month="2026-11", db=db, current_user=User(id=USER_ID))
  assert report.total_expenses == 0
  assert report.categories == []
  assert len(report.daily_expenses) == 30


def test_preferences_validation():
  for chart in ("pie", "bar", "line"):
    assert PreferencesUpdate(preferredChart=chart).preferredChart == chart
  for bad in ("", "donut", "PIE", None):
    with pytest.raises(ValidationError):
      PreferencesUpdate(preferredChart=bad)


def test_update_preferences_saves_chart(db):
  now = datetime(2026, 11, 1, tzinfo=timezone.utc)
  db.add(UserProfile(user_id=USER_ID, preferred_chart="pie", created_at=now, updated_at=now))
  db.commit()

  result = update_preferences(PreferencesUpdate(preferredChart="line"), current_user=User(id=USER_ID), db=db)

  assert result == {"preferredChart": "line"}
  saved = db.query(UserProfile.preferred_chart).filter(UserProfile.user_id == USER_ID).scalar()
  assert saved == "line"


def test_update_preferences_creates_missing_profile(db):
  update_preferences(PreferencesUpdate(preferredChart="bar"), current_user=User(id=USER_ID), db=db)
  saved = db.query(UserProfile.preferred_chart).filter(UserProfile.user_id == USER_ID).scalar()
  assert saved == "bar"
