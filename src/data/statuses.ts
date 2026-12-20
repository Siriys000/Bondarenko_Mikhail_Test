import type {
  OrderProcessingStatus,
  OrderStatusDefinition,
  PaymentStatus,
  PaymentStatusDefinition,
} from '../types/order';

export const ORDER_STATUS_SEQUENCE: OrderProcessingStatus[] = [
  'received',
  'in_review',
  'awaiting_approval',
  'ready_for_payment',
  'in_fulfillment',
  'completed',
];

export const ORDER_STATUS_META: Record<OrderProcessingStatus, OrderStatusDefinition> = {
  received: {
    id: 'received',
    step: 1,
    label: 'Заявка получена',
    shortLabel: 'Получена',
    badgeTone: 'slate',
    title: 'Заявка принята в обработку',
    summary:
      'Мы зарегистрировали ваш список товаров в учётной системе. Менеджер скоро начнёт подбор позиций и проверку наличия у поставщиков.',
    buyerActionRequired: false,
    buyerActionTitle: null,
    buyerActionDescription: null,
    nextStepHint: 'Подбор товаров поставщиков и расчёт предварительной стоимости.',
    defaultPaymentStatus: 'not_billed',
    invoiceHint: 'Итоговый счёт появится после подбора и согласования позиций. Сейчас доступен учебный образец.',
    primaryCtaLabel: 'Скачать образец счёта',
  },
  in_review: {
    id: 'in_review',
    step: 2,
    label: 'Подбор товаров',
    shortLabel: 'Подбор',
    badgeTone: 'blue',
    title: 'Подбираем товары поставщиков',
    summary:
      'Подобраны 9 из 10 позиций. По позиции №10 «Тройник DN160/110 45°» менеджер уточняет наличие, цену и срок отгрузки у поставщиков.',
    buyerActionRequired: false,
    buyerActionTitle: null,
    buyerActionDescription: null,
    nextStepHint:
      'После подбора оставшейся позиции мы передадим список на согласование и обновим итоговую сумму.',
    defaultPaymentStatus: 'unpaid',
    invoiceHint:
      'Счёт DEMO-853933 сформирован по уже оценённым позициям (учебный документ). После подбора №10 сумма может измениться.',
    primaryCtaLabel: 'Скачать счёт (PDF)',
  },
  awaiting_approval: {
    id: 'awaiting_approval',
    step: 3,
    label: 'Требуется согласование',
    shortLabel: 'Согласование',
    badgeTone: 'amber',
    title: 'Проверьте подобранные товары',
    summary:
      'Менеджер подготовил предложение по позициям заявки. Сверьте соответствие наименований поставщиков вашим исходным позициям и подтвердите состав.',
    buyerActionRequired: true,
    buyerActionTitle: 'Требуется ваше подтверждение',
    buyerActionDescription:
      'Проверьте наименования поставщиков, количество и ориентировочные сроки отгрузки. Если всё подходит — подтвердите подбор, и мы выставим финальный счёт.',
    nextStepHint: 'После подтверждения заявка перейдёт в статус «Счёт готов к оплате».',
    defaultPaymentStatus: 'unpaid',
    invoiceHint: 'Счёт будет окончательно зафиксирован сразу после вашего подтверждения подбора.',
    primaryCtaLabel: 'Подтвердить подбор',
    secondaryCtaLabel: 'Скачать счёт (PDF)',
  },
  ready_for_payment: {
    id: 'ready_for_payment',
    step: 4,
    label: 'Счёт готов к оплате',
    shortLabel: 'К оплате',
    badgeTone: 'indigo',
    title: 'Состав согласован, счёт готов',
    summary:
      'Все условия по заявке согласованы. Скачайте счёт DEMO-853933 для оплаты — после поступления средств мы сразу передадим заказ в резерв и отгрузку.',
    buyerActionRequired: true,
    buyerActionTitle: 'Ожидается оплата по счёту',
    buyerActionDescription:
      'Скачайте PDF-счёт и передайте в бухгалтерию. Обратите внимание: в прототипе приложен учебный счёт, он не предназначен для реальной оплаты.',
    nextStepHint: 'После оплаты начнётся резервирование и подготовка товаров к отгрузке.',
    defaultPaymentStatus: 'unpaid',
    invoiceHint: 'Итоговый счёт DEMO-853933 доступен в формате PDF. Учебный документ — не для оплаты.',
    primaryCtaLabel: 'Скачать счёт (PDF)',
  },
  in_fulfillment: {
    id: 'in_fulfillment',
    step: 5,
    label: 'Готовится к отгрузке',
    shortLabel: 'Комплектация',
    badgeTone: 'blue',
    title: 'Заказ комплектуется к отгрузке',
    summary:
      'Оплата подтверждена. Товары зарезервированы у поставщиков и готовятся к передаче в доставку. Сроки указаны индивидуально для каждой позиции.',
    buyerActionRequired: false,
    buyerActionTitle: null,
    buyerActionDescription: null,
    nextStepHint: 'Когда позиции будут готовы и переданы в отгрузку, статус обновится на «Завершена».',
    defaultPaymentStatus: 'paid',
    invoiceHint: 'Оплаченный счёт DEMO-853933 сохранён в архиве заявки.',
    primaryCtaLabel: 'Скачать счёт (PDF)',
  },
  completed: {
    id: 'completed',
    step: 6,
    label: 'Отгружена / завершена',
    shortLabel: 'Завершена',
    badgeTone: 'emerald',
    title: 'Заявка полностью отгружена',
    summary:
      'Все подобранные позиции отгружены покупателю. Копия счёта и состав заявки остаются доступны в кабинете для истории и сверки.',
    buyerActionRequired: false,
    buyerActionTitle: null,
    buyerActionDescription: null,
    nextStepHint: 'Все этапы обработки заявки успешно завершены.',
    defaultPaymentStatus: 'paid',
    invoiceHint: 'Архивная копия учебного счёта DEMO-853933 доступна для повторного скачивания.',
    primaryCtaLabel: 'Скачать счёт (PDF)',
  },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, PaymentStatusDefinition> = {
  not_billed: {
    id: 'not_billed',
    label: 'Счёт не выставлен',
    shortLabel: 'Не выставлен',
    description: 'Платёжный документ ещё не сформирован.',
    tone: 'slate',
  },
  unpaid: {
    id: 'unpaid',
    label: 'Не оплачен',
    shortLabel: 'Не оплачен',
    description: 'Оплата по заявке ещё не поступала.',
    tone: 'amber',
  },
  partially_paid: {
    id: 'partially_paid',
    label: 'Частично оплачен',
    shortLabel: 'Частично',
    description: 'Поступила часть суммы. Остаток уточняется в бухгалтерии.',
    tone: 'blue',
  },
  paid: {
    id: 'paid',
    label: 'Оплачен',
    shortLabel: 'Оплачен',
    description: 'Оплата подтверждена, ограничений на комплектацию нет.',
    tone: 'emerald',
  },
};

export const PAYMENT_STATUS_SEQUENCE: PaymentStatus[] = [
  'not_billed',
  'unpaid',
  'partially_paid',
  'paid',
];
