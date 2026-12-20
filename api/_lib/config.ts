export const RADAR_CONFIG = {
  TIMEZONE: 'Asia/Manila',
  MAIN_SYSTEM_URL:
    process.env.RADAR_MAIN_SYSTEM_URL ||
    'https://script.google.com/macros/s/AKfycbyhrJhK8cZT1yeTB9JA9NA_Sobn-fKMm39XqyssKr3LvOFQQvTJBpy2lC4HlbFW92Tuwg/exec',
  TERMINAL_URLS: {
    '7':
      process.env.RADAR_TERMINAL_7_URL ||
      'https://script.google.com/macros/s/AKfycbxCI_Q6EKl4UohcY14Q_IRWz30l3ZXybEfL8kAnAB4l9JWMaop5qPSg6CcGQPunZddo/exec',
    '8':
      process.env.RADAR_TERMINAL_8_URL ||
      'https://script.google.com/macros/s/AKfycbzzhEesW0-PD4Gno2F1blEcv63WRzdhazwsEq71nJ4eYfMvgt5rrzsouAtorFHMg2-P/exec',
    '9':
      process.env.RADAR_TERMINAL_9_URL ||
      'https://script.google.com/macros/s/AKfycbzjxoQcpUNlkv14jrhnprkT9gmz3KZtmw1y-Wj70s-PZeJHELl4yI8P2hBaTuonP5_jhQ/exec',
    '10':
      process.env.RADAR_TERMINAL_10_URL ||
      'https://script.google.com/macros/s/AKfycbyvRrO-NrfQsX38dQ-LBpSk54iZk0uhv1obPV66PkDWTbSA_I3krurwGR6kAwVjbHNivA/exec',
  } as Record<string, string>,
  PHOTO_FOLDER_ID:
    process.env.RADAR_PHOTO_FOLDER_ID || '1tfVa88dFjt-F4Xn-I2EGdbl7wCLAnMp4',
  SMSGATE_URL:
    process.env.SMSGATE_URL || 'https://api.sms-gate.app/3rdparty/v1/message',
  SMSGATE_USER: process.env.SMSGATE_USER || '',
  SMSGATE_PASS: process.env.SMSGATE_PASS || '',
  ADMIN_TOKEN: process.env.RADAR_ADMIN_TOKEN || '',
  GATE_PASSCODE: process.env.RADAR_GATE_PASSCODE || '0966',
};
