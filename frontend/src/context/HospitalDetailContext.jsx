import React, { createContext, useContext, useState, useCallback } from 'react';
import HospitalDetailDrawer from '../components/HospitalDetailDrawer';
import AddCallLogModal from '../components/AddCallLogModal';

const HospitalDetailContext = createContext(null);

export function HospitalDetailProvider({ children }) {
  const [open, setOpen] = useState(false);
  const [leadId, setLeadId] = useState(null);
  const [initialLead, setInitialLead] = useState(null);
  const [initialTab, setInitialTab] = useState(0);

  // Global Call Log Modal state
  const [callLogOpen, setCallLogOpen] = useState(false);
  const [callLogLead, setCallLogLead] = useState(null);
  const [callLogContacts, setCallLogContacts] = useState(null);
  const [callLogPrefill, setCallLogPrefill] = useState(null);

  const openHospitalDetail = useCallback((leadOrId, fallbackData = null, options = {}) => {
    if (!leadOrId) return;

    if (typeof leadOrId === 'object') {
      const id = leadOrId._id || leadOrId.id || leadOrId.leadId;
      if (!id) return;
      setLeadId(String(id));
      setInitialLead(leadOrId);
    } else {
      setLeadId(String(leadOrId));
      setInitialLead(fallbackData || null);
    }
    setInitialTab(typeof options?.initialTab === 'number' ? options.initialTab : 0);
    setOpen(true);
  }, []);

  const closeHospitalDetail = useCallback(() => {
    setOpen(false);
    // Delay clearing lead data until transition completes to prevent visual flash
    setTimeout(() => {
      setLeadId(null);
      setInitialLead(null);
    }, 300);
  }, []);

  const openCallLog = useCallback((leadOrId, options = {}) => {
    if (!leadOrId) return;

    // 1. Cleanly close the Hospital Details Drawer
    setOpen(false);

    // 2. Resolve lead object
    let leadObj = null;
    if (typeof leadOrId === 'object' && leadOrId !== null) {
      leadObj = leadOrId.lead && typeof leadOrId.lead === 'object' ? leadOrId.lead : leadOrId;
    } else if (typeof leadOrId === 'string') {
      leadObj = { _id: leadOrId };
    }

    setCallLogLead(leadObj);
    setCallLogContacts(options.contacts || null);
    setCallLogPrefill(options.prefill || null);
    setCallLogOpen(true);
  }, []);

  const closeCallLog = useCallback(() => {
    setCallLogOpen(false);
    setCallLogLead(null);
    setCallLogContacts(null);
    setCallLogPrefill(null);
  }, []);

  const handleLeadUpdated = useCallback((updatedLead) => {
    // Notify all dashboards, lists, and tables across the application to refresh
    window.dispatchEvent(
      new CustomEvent('telecrm:lead-updated', {
        detail: { leadId: updatedLead?._id || leadId, lead: updatedLead },
      })
    );
  }, [leadId]);

  return (
    <HospitalDetailContext.Provider
      value={{
        openHospitalDetail,
        closeHospitalDetail,
        openCallLog,
        closeCallLog,
      }}
    >
      {children}
      <HospitalDetailDrawer
        open={open}
        leadId={leadId}
        initialLead={initialLead}
        initialTab={initialTab}
        onClose={closeHospitalDetail}
        onLeadUpdated={handleLeadUpdated}
        onOpenCallLog={openCallLog}
      />
      {callLogOpen && callLogLead && (
        <AddCallLogModal
          open={callLogOpen}
          lead={callLogLead}
          initialContacts={callLogContacts}
          prefill={callLogPrefill}
          onClose={closeCallLog}
          onSuccess={(callLog, updatedLead) => {
            closeCallLog();
            handleLeadUpdated(updatedLead || callLogLead);
          }}
        />
      )}
    </HospitalDetailContext.Provider>
  );
}

export function useHospitalDetail() {
  const ctx = useContext(HospitalDetailContext);
  if (!ctx) {
    throw new Error('useHospitalDetail must be used within a HospitalDetailProvider');
  }
  return ctx;
}

export default HospitalDetailContext;

