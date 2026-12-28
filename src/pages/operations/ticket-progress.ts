export const progressLabels = {pending:'待登記', booking:'登記中', purchased:'已完成登記'} as const
export type TicketProgress = keyof typeof progressLabels
