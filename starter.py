"""Учебный пример расчёта цены для Python 3.10+.

fetch_offers — async-функция без аргументов. Она возвращает status
(success / partial / error) и offers (список предложений).
Денежные суммы — положительные Decimal с точностью до копейки.
seller — строка, delivery_days — неотрицательное целое число или None.
timeout_s — положительное число секунд.

Результат содержит price (Decimal), decision (APPLY / REVIEW / HOLD)
и reason. REVIEW требует ручной проверки перед применением.
"""

import asyncio
from decimal import Decimal, ROUND_DOWN


async def recommend_price(fetch_offers, current_price, min_price, timeout_s=2.0):
    try:
        result = await asyncio.wait_for(fetch_offers(), timeout=timeout_s)
    except asyncio.TimeoutError:
        return {
            "price": current_price,
            "decision": "HOLD",
            "reason": "Источник не ответил вовремя",
        }
    except Exception:
        return {
            "price": current_price,
            "decision": "HOLD",
            "reason": "Ошибка при получении предложений",
        }

    if result["status"] != "success":
        return {
            "price": current_price,
            "decision": "HOLD",
            "reason": f"Статус источника: {result['status']}",
        }

    best_price = min(
        (
            offer["price"]
            for offer in result["offers"]
            if offer["delivery_days"] is not None
            and offer["delivery_days"] <= 6
            and offer["seller"].casefold() != "myshop"
        ),
        default=None,
    )
    if best_price is None:
        return {
            "price": current_price,
            "decision": "HOLD",
            "reason": "Нет подходящих предложений конкурентов",
        }

    discounted_price = (best_price * Decimal("0.985")).quantize(
        Decimal("0.01"), rounding=ROUND_DOWN
    )
    price = max(discounted_price, min_price)
    if abs(price - current_price) > current_price * Decimal("0.30"):
        return {
            "price": price,
            "decision": "REVIEW",
            "reason": "Изменение цены превышает 30%",
        }

    return {
        "price": price,
        "decision": "APPLY",
        "reason": (
            "Применена минимальная допустимая цена"
            if min_price > discounted_price
            else "Лучшая цена конкурента снижена на 1,5%"
        ),
    }


async def sample_fetch_offers():
    return {
        "status": "success",
        "offers": [
            {"seller": "myshop", "price": Decimal("4300.00"), "delivery_days": 2},
            {"seller": "market-a", "price": Decimal("4400.00"), "delivery_days": None},
            {"seller": "market-b", "price": Decimal("4500.00"), "delivery_days": 7},
            {"seller": "market-c", "price": Decimal("4900.00"), "delivery_days": 2},
            {"seller": "market-d", "price": Decimal("4800.00"), "delivery_days": 6},
        ],
    }


if __name__ == "__main__":
    print(
        asyncio.run(
            recommend_price(sample_fetch_offers, Decimal("5000.00"), Decimal("4600.00"))
        )
    )
