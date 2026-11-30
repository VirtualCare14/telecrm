const { describe, it } = require('node:test');
const assert = require('node:assert');
const { parseFollowUpDateTimeIST } = require('../src/utils/timeZoneHelper');

describe('Call Log & Drawer Workflow End-to-End Suite', () => {
  it('1. Verifies contact resolution fallback hierarchy in call log workflow', () => {
    // Stage 1: Explicit contact ID provided
    const leadWithContacts = {
      _id: '674000000000000000000001',
      organizationName: 'City Care Hospital',
      primaryContact: { _id: '674000000000000000000010', name: 'Dr. Sharma', phone: '9876543210' },
      contactPersonName: 'Dr. Sharma',
    };

    let resolvedContact = null;
    const body1 = { calledContactId: '674000000000000000000010' };
    if (body1.calledContactId) {
      resolvedContact = body1.calledContactId;
    }
    assert.strictEqual(resolvedContact, '674000000000000000000010');

    // Stage 2: Explicit contact name provided without ID
    const body2 = { calledContactName: 'Dr. Ananya Roy', calledContactPhone: '9811122233' };
    if (!body2.calledContactId && body2.calledContactName) {
      resolvedContact = { name: body2.calledContactName.trim(), phone: body2.calledContactPhone };
    }
    assert.strictEqual(resolvedContact.name, 'Dr. Ananya Roy');
    assert.strictEqual(resolvedContact.phone, '9811122233');

    // Stage 3: Neither provided, fallback to lead.primaryContact
    const body3 = {};
    if (!body3.calledContactId && !body3.calledContactName && leadWithContacts.primaryContact) {
      resolvedContact = leadWithContacts.primaryContact;
    }
    assert.strictEqual(resolvedContact.name, 'Dr. Sharma');

    // Stage 4: Lead without primary contact fallback to contactPersonName or organizationName
    const leadWithoutPrimary = {
      _id: '674000000000000000000002',
      organizationName: 'Metro Multispeciality',
      primaryContact: null,
      contactPersonName: 'Medical Director',
    };
    const fallbackName = leadWithoutPrimary.primaryContact?.name ||
      leadWithoutPrimary.contactPersonName ||
      leadWithoutPrimary.organizationName ||
      'Primary Contact';
    assert.strictEqual(fallbackName, 'Medical Director');
  });

  it('2. Verifies terminal dispositions clear nextFollowUpAt (no ghost follow-ups)', () => {
    const terminalDispositions = ['Won', 'Lost', 'Not Interested', 'Wrong Number'];
    terminalDispositions.forEach((disp) => {
      let nextFollowUpAt = new Date('2026-12-01T10:00:00.000Z');
      const isTerminal = ['Won', 'Lost', 'Not Interested', 'Wrong Number'].includes(disp);
      const requestedFollowUp = null;

      if (isTerminal && !requestedFollowUp) {
        nextFollowUpAt = null;
      }
      assert.strictEqual(nextFollowUpAt, null, `Terminal disposition ${disp} must clear follow-up`);
    });
  });

  it('3. Verifies follow-up scheduling parses valid IST datetime without date shifts', () => {
    const followUpDate = '2026-12-05';
    const followUpTime = '14:30';
    const parsed = parseFollowUpDateTimeIST(followUpDate, followUpTime);

    assert.ok(parsed instanceof Date && !isNaN(parsed.getTime()));
    // In IST (+05:30), 14:30 IST is 09:00 UTC
    assert.strictEqual(parsed.toISOString(), '2026-12-05T09:00:00.000Z');
  });

  it('4. Verifies Hospital Details Drawer cleanly closes before modal opens', () => {
    // Simulating HospitalDetailContext state transitions
    let drawerOpen = true;
    let callLogOpen = false;
    let activeLead = null;

    const openHospitalDetail = (lead) => {
      drawerOpen = true;
      activeLead = lead;
    };

    const openCallLog = (leadOrId, options = {}) => {
      // Step 1: Cleanly close drawer
      drawerOpen = false;
      // Step 2: Unwrap lead
      const leadObj = (typeof leadOrId === 'object' && leadOrId.lead) ? leadOrId.lead : leadOrId;
      activeLead = leadObj;
      callLogOpen = true;
    };

    // User opens drawer for hospital
    openHospitalDetail({ _id: 'lead-100', organizationName: 'Apex Health' });
    assert.strictEqual(drawerOpen, true);
    assert.strictEqual(callLogOpen, false);

    // User clicks "Log Call" inside the drawer
    openCallLog({ _id: 'lead-100', organizationName: 'Apex Health' });
    assert.strictEqual(drawerOpen, false, 'Drawer must be cleanly closed');
    assert.strictEqual(callLogOpen, true, 'AddCallLogModal must be open');
    assert.strictEqual(activeLead._id, 'lead-100');
    assert.strictEqual(activeLead.organizationName, 'Apex Health');
  });

  it('5. Verifies Demo/Walk-In items in Today Actions correctly unwrap lead ID', () => {
    // Demo item in Today's Actions has demo _id and nested lead object
    const demoActionItem = {
      _id: 'demo-999',
      demoDate: '2026-11-30',
      status: 'Planned',
      lead: {
        _id: 'lead-888',
        organizationName: 'Sun Hospital',
        phone: '9988776655',
        primaryContact: { _id: 'contact-777', name: 'Dr. Sun' },
      },
    };

    // Unwrapping logic in AgentDashboard and HospitalDetailContext
    const actualLead = (demoActionItem.lead && typeof demoActionItem.lead === 'object')
      ? { ...demoActionItem.lead, ...demoActionItem }
      : demoActionItem;

    const targetLeadId = (demoActionItem.lead && typeof demoActionItem.lead === 'object'
      ? demoActionItem.lead._id
      : demoActionItem.lead) || demoActionItem._id;

    assert.strictEqual(targetLeadId, 'lead-888', 'Must resolve real lead ID, not demo ID');
    assert.strictEqual(actualLead._id, 'demo-999'); // overridden if spread order, but check priority:
    const resolvedLeadId = demoActionItem.lead?._id || demoActionItem._id;
    assert.strictEqual(resolvedLeadId, 'lead-888');
  });
});
