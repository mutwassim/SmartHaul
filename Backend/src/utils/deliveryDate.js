// Delivery is a Pakistan calendar day, represented at midnight UTC.
const OFFSET = 5 * 60 * 60 * 1000;
const dateOnly = value => new Date(new Date(+new Date(value) + OFFSET).toISOString().slice(0, 10));
const today = () => dateOnly(Date.now());
const deadline = day => new Date(+dateOnly(day) + 86400000 - OFFSET - 1);
module.exports = { today, deadline, dateOnly };
