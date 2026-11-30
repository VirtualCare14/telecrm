const { body } = require('express-validator');

exports.createCallLog = [
  body('calledContactId').optional({ checkFalsy: true }).trim(),
  body('calledContactName').optional({ checkFalsy: true }).trim(),
  body('calledContactPhone').optional({ checkFalsy: true }).trim(),
  body('contactName').optional({ checkFalsy: true }).trim(),
  body('disposition').trim().notEmpty().withMessage('disposition is required'),
  body('leadTemperature').optional().trim(),
  body('remark').trim().notEmpty().withMessage('remark is required'),
  body('calledAt').optional({ checkFalsy: true }).isISO8601().withMessage('calledAt must be a valid ISO8601 date-time'),
  body('followUpAt').optional({ checkFalsy: true }).custom((val) => {
    if (!val) return true;
    const d = new Date(val);
    if (isNaN(d.getTime())) {
      throw new Error('followUpAt must be a valid date or date-time');
    }
    return true;
  }),
];

