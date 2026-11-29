from datetime import date
from decimal import Decimal

import pytest
from app.routers.finances import (
    get_billing_date_for_month,
    get_next_month,
    process_due_subscriptions,
)
from app.schemas.finances import SubscriptionCreate, SubscriptionUpdate
from app.models import (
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
from app.models.recurring_subscription import RecurringSubscription
from app.models.transaction import Transaction
from app.models.user import User
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.database import Base


def test_billing_date_for_month_edge_cases():
  # Dzień 31 w miesiącach mających 30 dni (kwiecień) -> 30 kwietnia
  assert get_billing_date_for_month(2026, 4, 31) == date(2026, 4, 30)
  assert get_billing_date_for_month(2026, 4, 30) == date(2026, 4, 30)
  assert get_billing_date_for_month(2026, 4, 15) == date(2026, 4, 15)

  # Dzień 29, 30, 31 w lutym zwykłym (2025 -> 28 dni) -> 28 lutego
  assert get_billing_date_for_month(2025, 2, 31) == date(2025, 2, 28)
  assert get_billing_date_for_month(2025, 2, 30) == date(2025, 2, 28)
  assert get_billing_date_for_month(2025, 2, 29) == date(2025, 2, 28)
  assert get_billing_date_for_month(2025, 2, 10) == date(2025, 2, 10)

  # Dzień 31 w lutym przestępnym (2024 -> 29 dni) -> 29 lutego
  assert get_billing_date_for_month(2024, 2, 31) == date(2024, 2, 29)


def test_get_next_month():
  assert get_next_month(2026, 11) == (2026, 12)
  assert get_next_month(2026, 12) == (2027, 1)
  assert get_next_month(2027, 1) == (2027, 2)


def test_subscription_create_validation():
  # Poprawny model
  sub = SubscriptionCreate(
      title="Spotify",
      amount=Decimal("19.99"),
      category_id=1,
      billing_day=15,
  )
  assert sub.title == "Spotify"
  assert sub.billing_day == 15
  assert sub.amount == Decimal("19.99")

  # Kwota ujemna lub zero
  for bad_amount in ("0", "-10.00", "0.00"):
    with pytest.raises(ValidationError):
      SubscriptionCreate(
          title="Spotify",
          amount=bad_amount,
          category_id=1,
          billing_day=15,
      )

  # Błędny dzień rozliczenia (poza zakresem 1-31)
  for bad_day in (0, 32, -1, 100):
    with pytest.raises(ValidationError):
      SubscriptionCreate(
          title="Spotify",
          amount=Decimal("20.00"),
          category_id=1,
          billing_day=bad_day,
      )

  # Pusta nazwa
  for bad_title in ("", "   "):
    with pytest.raises(ValidationError):
      SubscriptionCreate(
          title=bad_title,
          amount=Decimal("20.00"),
          category_id=1,
          billing_day=10,
      )


def test_process_due_subscriptions_creates_single_transaction_and_no_duplicates():
  # Test w pamięci z SQLite
  engine = create_engine("sqlite:///:memory:")
  Base.metadata.create_all(bind=engine)

  with Session(engine) as db:
    # Utwórz subskrypcję z terminem dzisiejszym
    sub = RecurringSubscription(
        id=1,
        household_id=1,
        user_id=42,
        category_id=1,
        title="Netflix",
        amount=Decimal("43.00"),
        currency="PLN",
        billing_day=10,
        next_billing_date=date(2026, 11, 10),
        is_active=True,
    )
    db.add(sub)
    db.commit()

    # Przetwórz na dzień 2026-11-15 (zaległa subskrypcja z 10 listopada)
    created = process_due_subscriptions(db, user_id=42, as_of=date(2026, 11, 15))
    assert len(created) == 1
    assert created[0].amount == Decimal("43.00")
    assert created[0].description == "Netflix"
    assert created[0].transaction_date == date(2026, 11, 10)

    # Subskrypcja powinna mieć przesuniętą datę na grudzień
    db.refresh(sub)
    assert sub.next_billing_date == date(2026, 12, 10)

    # Ponowne uruchomienie nie może utworzyć duplikatu
    created_again = process_due_subscriptions(db, user_id=42, as_of=date(2026, 11, 15))
    assert len(created_again) == 0

    # Sprawdzenie liczby transakcji w bazie
    tx_count = db.query(Transaction).filter(Transaction.recurring_subscription_id == sub.id).count()
    assert tx_count == 1
