const { describe, it, before } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

describe('WhatsApp URL & Phone Normalization Regression Suite', () => {
  let helper;

  before(async () => {
    const helperPath = path.resolve(__dirname, '../../frontend/src/utils/whatsappHelper.js');
    helper = await import(pathToFileURL(helperPath).href);
  });

  it('1. Normalizes 10-digit Indian phone numbers with 91 prefix', () => {
    const res = helper.normalizeWhatsAppPhone('9876543210');
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.normalized, '919876543210');
    assert.strictEqual(res.displayPhone, '+91 9876543210');
  });

  it('2. Handles +91 prefix without duplicating country code', () => {
    const res = helper.normalizeWhatsAppPhone('+91 98765-43210');
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.normalized, '919876543210');
  });

  it('3. Strips spaces, parentheses, hyphens, and leading 0/00', () => {
    const res1 = helper.normalizeWhatsAppPhone('(098) 765-43210');
    assert.strictEqual(res1.isValid, true);
    assert.strictEqual(res1.normalized, '919876543210');

    const res2 = helper.normalizeWhatsAppPhone('0091 98765 43210');
    assert.strictEqual(res2.isValid, true);
    assert.strictEqual(res2.normalized, '919876543210');
  });

  it('4. Handles numeric phone values cleanly', () => {
    const res = helper.normalizeWhatsAppPhone(9876543210);
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.normalized, '919876543210');
  });

  it('5. Extracts phone from Contact object and nested Lead primaryContact object', () => {
    const contactObj = { _id: 'c1', name: 'Dr. Roy', phone: '98111-22233' };
    const resContact = helper.createWhatsAppUrl(contactObj, 'Hello Doctor');
    assert.strictEqual(resContact.success, true);
    assert.strictEqual(resContact.url, 'https://wa.me/919811122233?text=Hello%20Doctor');

    const leadObj = { _id: 'l1', organizationName: 'Apex', primaryContact: { phone: '+91 98000 11111' } };
    const resLead = helper.createWhatsAppUrl(leadObj);
    assert.strictEqual(resLead.success, true);
    assert.strictEqual(resLead.url, 'https://wa.me/919800011111');
  });

  it('6. Rejects arbitrary non-phone objects (e.g. React event) without [object Object]', () => {
    const syntheticEvent = { type: 'click', target: {} };
    const res = helper.createWhatsAppUrl(syntheticEvent, 'Hi');
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.url, '');
    assert.ok(!res.url.includes('[object'));
  });

  it('7. Rejects missing or invalid phone numbers with clear error', () => {
    for (const bad of ['', null, undefined, '12345', 'N/A']) {
      const res = helper.createWhatsAppUrl(bad, 'Test');
      assert.strictEqual(res.success, false);
      assert.strictEqual(res.url, '');
      assert.ok(res.error && res.error.length > 0);
    }
  });

  it('8. Encodes predefined multiline WhatsApp messages properly', () => {
    const msg = 'Hello Dr. Sharma,\nHospital: City Care & Clinic';
    const res = helper.createWhatsAppUrl('9876543210', msg);
    assert.strictEqual(res.success, true);
    assert.ok(res.url.startsWith('https://wa.me/919876543210?text='));
    assert.ok(res.url.includes('%0A'));
    assert.ok(res.url.includes('%26'));
  });

  it('9. openWhatsAppChat passes strictly string https://wa.me/... URL to window.open', () => {
    let openedUrl = null;
    let openedTarget = null;
    global.window = {
      open: (u, target) => {
        openedUrl = u;
        openedTarget = target;
      },
    };

    try {
      const okRes = helper.openWhatsAppChat('9876543210', 'Hello!');
      assert.strictEqual(okRes.success, true);
      assert.strictEqual(typeof openedUrl, 'string');
      assert.strictEqual(openedUrl, 'https://wa.me/919876543210?text=Hello!');
      assert.strictEqual(openedTarget, '_blank');

      openedUrl = null;
      const badRes = helper.openWhatsAppChat({ type: 'click' }, 'Hello!');
      assert.strictEqual(badRes.success, false);
      assert.strictEqual(openedUrl, null, 'window.open must not be called on invalid input');
    } finally {
      delete global.window;
    }
  });

  it('10. Google Maps: prefers verified hospital coordinates over address', () => {
    const lead = {
      _id: 'l1',
      organizationName: 'City Care Hospital',
      address: '123 MG Road, Bengaluru',
      hospitalCoordinates: { latitude: 12.9716, longitude: 77.5946, isVerified: true },
    };
    const res = helper.resolveHospitalMapsLink(lead);
    assert.strictEqual(res.isAvailable, true);
    assert.strictEqual(res.type, 'coordinates');
    assert.strictEqual(res.url, 'https://www.google.com/maps/search/?api=1&query=12.9716%2C77.5946');
  });

  it('11. Google Maps: uses encoded hospital address when coordinates are absent', () => {
    const lead = {
      _id: 'l2',
      organizationName: 'Metro Hospital',
      address: 'Sector 18, Noida, UP',
      hospitalCoordinates: { latitude: null, longitude: null },
    };
    const res = helper.resolveHospitalMapsLink(lead);
    assert.strictEqual(res.isAvailable, true);
    assert.strictEqual(res.type, 'address');
    assert.strictEqual(
      res.url,
      'https://www.google.com/maps/search/?api=1&query=Metro%20Hospital%2C%20Sector%2018%2C%20Noida%2C%20UP'
    );
  });

  it('12. Google Maps: marks unavailable for incomplete/placeholder or missing location', () => {
    for (const badAddr of ['', 'N/A', 'na', '-', 'unknown', 'ab']) {
      const res = helper.resolveHospitalMapsLink({
        _id: 'l3',
        organizationName: 'Test Clinic',
        address: badAddr,
      });
      assert.strictEqual(res.isAvailable, false);
      assert.strictEqual(res.type, 'unavailable');
      assert.strictEqual(res.url, '');
    }
  });

  it('13. Google Maps: never uses createdLocation (agent GPS) when hospitalCoordinates are missing', () => {
    const lead = {
      _id: 'l4',
      organizationName: 'Sunrise Clinic',
      address: '',
      createdLocation: { latitude: 28.6139, longitude: 77.209 },
    };
    const res = helper.resolveHospitalMapsLink(lead);
    assert.strictEqual(res.isAvailable, false);
    assert.strictEqual(res.url, '');
  });

  it('14. Demo Invitation: formats customer demo WhatsApp message with hospital, date, time, maps link, and agenda', () => {
    const msg = helper.generateCustomerDemoInvitationMessage({
      hospitalName: 'Apollo Diagnostics',
      demoDate: '2026-12-10',
      demoTime: '11:30',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=12.9716%2C77.5946',
      remarks: 'OPD & Billing Module Demo',
    });

    assert.ok(msg.includes('*Apollo Diagnostics*'));
    assert.ok(msg.includes('📅 Date:'));
    assert.ok(msg.includes('⏰ Time: 11:30'));
    assert.ok(msg.includes('📍 Hospital Location: https://www.google.com/maps/search/?api=1&query=12.9716%2C77.5946'));
    assert.ok(msg.includes('OPD & Billing Module Demo'));
    assert.ok(msg.includes('Orange Virtual Connect'));
  });

  it('15. Demo Invitation: omits Hospital Location line cleanly when Maps URL is unavailable', () => {
    const msg = helper.generateCustomerDemoInvitationMessage({
      hospitalName: 'Care Clinic',
      demoDate: '2026-12-10',
      demoTime: '15:00',
      googleMapsUrl: '',
      remarks: '',
      lead: { organizationName: 'Care Clinic', address: '' },
    });

    assert.ok(msg.includes('*Care Clinic*'));
    assert.ok(!msg.includes('📍 Hospital Location:'), 'Must omit location line when unavailable');
    assert.ok(!msg.includes('[object Object]'));
    assert.ok(msg.includes('Orange Virtual Connect'));
  });

  it('16. Dynamic Recipient: selects contact, hospital primary, or manual number without substituting hospital default', () => {
    const contacts = [
      { _id: 'c1', name: 'Dr. Primary', phone: '9800000001', isPrimary: true },
      { _id: 'c2', name: 'Mr. Admin', phone: '9800000002', isPrimary: false },
    ];
    const hospitalPhone = '9800000000';

    const resolveRecipient = (mode, contactId, manualPhone) => {
      if (mode === 'manual') return { name: 'Manual', phone: manualPhone };
      if (mode === 'hospital') return { name: 'Hospital', phone: hospitalPhone };
      const c = contacts.find((x) => x._id === contactId) || contacts[0];
      return { name: c.name, phone: c.phone };
    };

    // 1. Primary contact
    const r1 = resolveRecipient('contact', 'c1', '');
    assert.strictEqual(helper.normalizeWhatsAppPhone(r1.phone).normalized, '919800000001');

    // 2. Another existing contact
    const r2 = resolveRecipient('contact', 'c2', '');
    assert.strictEqual(helper.normalizeWhatsAppPhone(r2.phone).normalized, '919800000002');

    // 3. Primary hospital number
    const r3 = resolveRecipient('hospital', '', '');
    assert.strictEqual(helper.normalizeWhatsAppPhone(r3.phone).normalized, '919800000000');

    // 4. Manual number with +91, spaces, hyphens
    const r4 = resolveRecipient('manual', '', '+91 98111-22233');
    const urlRes = helper.createWhatsAppUrl(r4.phone, 'Demo Test');
    assert.strictEqual(urlRes.success, true);
    assert.ok(urlRes.url.startsWith('https://wa.me/919811122233?text='));

    // 5. Invalid manual number must NOT fall back to hospital default
    const r5 = resolveRecipient('manual', '', '123');
    const badRes = helper.createWhatsAppUrl(r5.phone, 'Demo Test');
    assert.strictEqual(badRes.success, false);
    assert.strictEqual(badRes.url, '');
  });
});
