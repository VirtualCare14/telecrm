import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Drawer,
  Box,
  Typography,
  IconButton,
  Button,
  Chip,
  Tabs,
  Tab,
  Divider,
  Stack,
  CircularProgress,
  Alert,
  Tooltip,
  Paper,
  Grid,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Checkbox,
  FormControlLabel,
  Avatar,
  Table,
  TableHead,
  TableRow,
  TableCell,
  TableBody,
  Skeleton,
  Autocomplete,
} from '@mui/material';
import {
  Close,
  OpenInNew,
  Phone,
  PhoneInTalk,
  WhatsApp as WhatsAppIcon,
  Schedule,
  LaptopMac,
  DirectionsWalk,
  EmojiEvents,
  Cancel,
  Edit,
  PersonAdd,
  ContentCopy,
  Check as CheckIcon,
  LocationOn,
  Business,
  Person,
  AssignmentInd,
  CalendarMonth,
  History,
  InfoOutlined,
  Email,
  WarningAmber,
  CheckCircle,
  Refresh,
  Launch,
  Send,
  SwapHoriz,
  GpsFixed,
  PhotoCamera,
  Star,
  CheckCircleOutline,
  DragIndicator,
  RestartAlt,
  ExpandMore,
  ExpandLess,
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import {
  getLead,
  getLeadContacts,
  addContact,
  updateContact,
  setPrimaryContact,
  listCallLogs,
  createCallLog,
  listActivities,
  listDemos,
  createDemo,
  updateDemoStatus,
  listWalkIns,
  createWalkIn,
  updateWalkInStatus,
  listSalesFollowUps,
  rescheduleFollowUp,
  completeFollowUp,
  closeWon,
  closeLost,
  reopenLead,
  updateLead,
  transferLead,
  sendWhatsAppActivity,
} from '../services/leadsService';
import { getActiveAgents } from '../services/agentService';
import CalendarDatePicker from './CalendarDatePicker';
import {
  formatDateTime,
  formatDate,
  formatTime,
  formatDateToYYYYMMDD,
  formatTimeTo24H,
  splitDateAnd24HTime,
  combineDateAndTime,
  toLocalDatetimeInput,
  toISOFromLocalDatetime,
  isOverdue,
  isUpcoming,
} from '../utils/dateHelpers';
import {
  normalizeWhatsAppPhone,
  generateSalesAgentTemplate,
  generateDemoWhatsAppMessage,
  generateCustomerDemoInvitationMessage,
  createWhatsAppUrl,
  openWhatsAppChat,
  resolveHospitalMapsLink,
} from '../utils/whatsappHelper';
import {
  CALL_DISPOSITIONS,
  LOST_REASONS,
  LEAD_SOURCES,
  INDUSTRIES,
  ORGANIZATION_TYPES,
  SOFTWARE_OPTIONS,
} from '../utils/constants';
import LeadActionModal from './LeadActionModal';

// Helper for disposition colors
const getDispositionStyle = (disposition) => {
  switch (disposition) {
    case 'Interested':
    case 'Connected':
    case 'Appointment Booked':
    case 'Demo Requested':
      return { color: '#059669', bg: 'rgba(16, 185, 129, 0.1)', border: '#a7f3d0' };
    case 'Call Back Later':
    case 'Follow-up Required':
    case 'Decision Maker Unavailable':
    case 'Referred to Another Person':
    case 'Proposal Discussion':
    case 'Negotiation':
      return { color: '#0284c7', bg: 'rgba(2, 132, 199, 0.1)', border: '#bae6fd' };
    case 'Not Interested':
    case 'Wrong Number':
      return { color: '#dc2626', bg: 'rgba(239, 68, 68, 0.1)', border: '#fecaca' };
    case 'No Answer':
    case 'Busy':
    case 'Not Reachable':
    case 'Switched Off':
      return { color: '#d97706', bg: 'rgba(245, 158, 11, 0.1)', border: '#fde68a' };
    default:
      return { color: '#64748b', bg: '#f1f5f9', border: '#e2e8f0' };
  }
};

const DRAWER_STORAGE_KEY = 'telecrm:hospital-drawer-layout';

const getDefaultDrawerLayout = () => {
  const vpWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vpHeight = typeof window !== 'undefined' ? window.innerHeight : 800;

  if (vpWidth < 600) {
    return {
      x: 0,
      y: 0,
      width: vpWidth,
      height: vpHeight,
      isCustomized: false,
    };
  }

  const defaultWidth = Math.min(Math.max(vpWidth * 0.58, 800), Math.min(vpWidth, 920));
  return {
    x: Math.max(0, vpWidth - defaultWidth),
    y: 0,
    width: defaultWidth,
    height: vpHeight,
    isCustomized: false,
  };
};

const loadSavedDrawerLayout = () => {
  try {
    const raw = sessionStorage.getItem(DRAWER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.width === 'number' && typeof parsed.height === 'number') {
        const vpWidth = typeof window !== 'undefined' ? window.innerWidth : 1200;
        const vpHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
        if (vpWidth < 600) {
          return getDefaultDrawerLayout();
        }
        const minW = vpWidth < 960 ? 400 : 500;
        const clampedW = Math.max(minW, Math.min(parsed.width, vpWidth));
        const clampedH = Math.max(350, Math.min(parsed.height, vpHeight));
        const clampedX = Math.max(0, Math.min(parsed.x, vpWidth - 100));
        const clampedY = Math.max(0, Math.min(parsed.y, vpHeight - 60));
        return {
          x: clampedX,
          y: clampedY,
          width: clampedW,
          height: clampedH,
          isCustomized: parsed.isCustomized ?? true,
        };
      }
    }
  } catch (e) {
    // ignore
  }
  return getDefaultDrawerLayout();
};

export default function HospitalDetailDrawer({
  open,
  leadId,
  initialLead = null,
  initialTab = 0,
  onClose,
  onLeadUpdated,
  onOpenCallLog,
}) {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);

  // Draggable and Resizable layout state
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 600;
  const [layout, setLayout] = useState(() => loadSavedDrawerLayout());
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(null); // 'w', 'e', 'n', 's', 'nw', 'ne', 'sw', 'se'
  const dragStartRef = useRef(null);
  const resizeStartRef = useRef(null);

  // Window resize handler to keep drawer clamped inside viewport
  useEffect(() => {
    const handleWindowResize = () => {
      setLayout((prev) => {
        const vpWidth = window.innerWidth;
        const vpHeight = window.innerHeight;
        if (vpWidth < 600) {
          return getDefaultDrawerLayout();
        }
        const minW = vpWidth < 960 ? 400 : 500;
        const clampedW = Math.max(minW, Math.min(prev.width, vpWidth));
        const clampedH = Math.max(350, Math.min(prev.height, vpHeight));
        const clampedX = Math.max(0, Math.min(prev.x, vpWidth - 100));
        const clampedY = Math.max(0, Math.min(prev.y, vpHeight - 60));
        return {
          ...prev,
          x: clampedX,
          y: clampedY,
          width: clampedW,
          height: clampedH,
        };
      });
    };
    window.addEventListener('resize', handleWindowResize);
    return () => window.removeEventListener('resize', handleWindowResize);
  }, []);

  // Save customized layout to sessionStorage
  useEffect(() => {
    if (!isDragging && !isResizing && layout.isCustomized) {
      try {
        sessionStorage.setItem(DRAWER_STORAGE_KEY, JSON.stringify(layout));
      } catch (e) {}
    }
  }, [layout, isDragging, isResizing]);

  // Pointer drag and resize move & up listeners
  useEffect(() => {
    if (!isDragging && !isResizing) return;

    const onPointerMove = (e) => {
      if (isDragging && dragStartRef.current) {
        const deltaX = e.clientX - dragStartRef.current.startX;
        const deltaY = e.clientY - dragStartRef.current.startY;
        const vpWidth = window.innerWidth;
        const vpHeight = window.innerHeight;

        const nextX = Math.max(0, Math.min(dragStartRef.current.initialX + deltaX, vpWidth - 100));
        const nextY = Math.max(0, Math.min(dragStartRef.current.initialY + deltaY, vpHeight - 60));

        setLayout((prev) => ({
          ...prev,
          x: nextX,
          y: nextY,
          isCustomized: true,
        }));
      } else if (isResizing && resizeStartRef.current) {
        const { startX, startY, initialX, initialY, initialWidth, initialHeight, direction } = resizeStartRef.current;
        const deltaX = e.clientX - startX;
        const deltaY = e.clientY - startY;

        const vpWidth = window.innerWidth;
        const vpHeight = window.innerHeight;
        const minW = vpWidth < 960 ? 400 : 500;
        const minH = 350;

        let nextWidth = initialWidth;
        let nextHeight = initialHeight;
        let nextX = initialX;
        let nextY = initialY;

        if (direction.includes('w')) {
          const rawW = initialWidth - deltaX;
          nextWidth = Math.max(minW, Math.min(rawW, initialX + initialWidth));
          nextX = initialX + (initialWidth - nextWidth);
        } else if (direction.includes('e')) {
          const maxAllowedW = vpWidth - initialX;
          nextWidth = Math.max(minW, Math.min(initialWidth + deltaX, maxAllowedW));
        }

        if (direction.includes('n')) {
          const rawH = initialHeight - deltaY;
          nextHeight = Math.max(minH, Math.min(rawH, initialY + initialHeight));
          nextY = initialY + (initialHeight - nextHeight);
        } else if (direction.includes('s')) {
          const maxAllowedH = vpHeight - initialY;
          nextHeight = Math.max(minH, Math.min(initialHeight + deltaY, maxAllowedH));
        }

        setLayout({
          x: nextX,
          y: nextY,
          width: nextWidth,
          height: nextHeight,
          isCustomized: true,
        });
      }
    };

    const onPointerUp = () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      setIsDragging(false);
      setIsResizing(null);
      dragStartRef.current = null;
      resizeStartRef.current = null;
    };

    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [isDragging, isResizing]);

  const handleDragPointerDown = (e) => {
    if (isMobile) return;
    if (e.button !== 0) return;

    // Prevent drag when clicking interactive elements
    const interactive = e.target.closest(
      'button, a, input, select, textarea, [role="tab"], [role="button"], .MuiChip-root, .MuiIconButton-root, .MuiTabs-root, .no-drag'
    );
    if (interactive) return;

    setIsDragging(true);
    dragStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialX: layout.x,
      initialY: layout.y,
    };
    e.preventDefault();
  };

  const handleResizeStart = (e, direction) => {
    if (isMobile) return;
    e.preventDefault();
    e.stopPropagation();

    setIsResizing(direction);
    resizeStartRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialX: layout.x,
      initialY: layout.y,
      initialWidth: layout.width,
      initialHeight: layout.height,
      direction,
    };
  };

  const handleResetLayout = () => {
    sessionStorage.removeItem(DRAWER_STORAGE_KEY);
    setLayout(getDefaultDrawerLayout());
  };

  const isAdmin = Boolean(
    currentUser?.role?.toUpperCase() === 'ADMIN' ||
    (currentUser?.agentRole && currentUser.agentRole.toLowerCase() === 'admin') ||
    currentUser?.username?.toLowerCase() === 'admin'
  );
  const isSalesAgent = Boolean(
    currentUser?.agentRole && currentUser.agentRole.toLowerCase().includes('sales')
  );

  // Main Lead Data State
  const [lead, setLead] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [callLogs, setCallLogs] = useState([]);
  const [activities, setActivities] = useState([]);
  const [demos, setDemos] = useState([]);
  const [walkIns, setWalkIns] = useState([]);
  const [salesFollowUps, setSalesFollowUps] = useState([]);
  const [activeAgents, setActiveAgents] = useState([]);

  // UI state
  const [currentTab, setCurrentTab] = useState(0);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Dialog states
  const [leadActionOpen, setLeadActionOpen] = useState(false);
  const [callLogOpen, setCallLogOpen] = useState(false);
  const [callError, setCallError] = useState(null);
  const [callData, setCallData] = useState({
    calledContactId: '',
    calledContactName: '',
    calledContactPhone: '',
    callDate: formatDateToYYYYMMDD(new Date()),
    callTime: formatTimeTo24H(new Date()),
    disposition: '',
    remark: '',
    followUpDate: '',
    followUpTime: '',
    existingSoftwareUsed: 'Unknown',
    softwareName: '',
  });
  const [savingCall, setSavingCall] = useState(false);

  const [rescheduleDialogOpen, setRescheduleDialogOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('10:00');
  const [rescheduleRemark, setRescheduleRemark] = useState('');
  const [savingReschedule, setSavingReschedule] = useState(false);
  const [rescheduleError, setRescheduleError] = useState(null);
  const [rescheduleLeadSnapshot, setRescheduleLeadSnapshot] = useState(null);

  const [demoDialogOpen, setDemoDialogOpen] = useState(false);
  const [editingDemoId, setEditingDemoId] = useState(null);
  const [demoDate, setDemoDate] = useState('');
  const [demoTime, setDemoTime] = useState('11:00');
  const [demoSalesAgent, setDemoSalesAgent] = useState('');
  const [demoRemarks, setDemoRemarks] = useState('');
  const [demoGoogleMapsUrl, setDemoGoogleMapsUrl] = useState('');
  const [savingDemo, setSavingDemo] = useState(false);
  const [demoError, setDemoError] = useState(null);
  const [scheduledDemoResult, setScheduledDemoResult] = useState(null);
  const [demoShareRecipientMode, setDemoShareRecipientMode] = useState('contact'); // 'contact' | 'hospital' | 'agent' | 'manual'
  const [demoShareContactId, setDemoShareContactId] = useState('');
  const [demoShareAgentId, setDemoShareAgentId] = useState('');
  const [demoShareManualPhone, setDemoShareManualPhone] = useState('');
  const [demoShareMessage, setDemoShareMessage] = useState('');
  const [demoShareError, setDemoShareError] = useState(null);
  const [demoLeadSnapshot, setDemoLeadSnapshot] = useState(null);

  const [walkInDialogOpen, setWalkInDialogOpen] = useState(false);
  const [walkInDate, setWalkInDate] = useState('');
  const [walkInTime, setWalkInTime] = useState('11:00');
  const [walkInSalesAgent, setWalkInSalesAgent] = useState('');
  const [walkInRemarks, setWalkInRemarks] = useState('');
  const [savingWalkIn, setSavingWalkIn] = useState(false);

  const [closeDialogOpen, setCloseDialogOpen] = useState(false);
  const [closeMode, setCloseMode] = useState('won'); // 'won' | 'lost'
  const [dealValue, setDealValue] = useState('');
  const [product, setProduct] = useState('');
  const [lostReason, setLostReason] = useState('Not Interested');
  const [closingRemark, setClosingRemark] = useState('');
  const [savingClose, setSavingClose] = useState(false);

  const [transferDialogOpen, setTransferDialogOpen] = useState(false);
  const [transferTargetAgent, setTransferTargetAgent] = useState('');
  const [transferReason, setTransferReason] = useState('Workload rebalancing');
  const [transferRemarks, setTransferRemarks] = useState('');
  const [savingTransfer, setSavingTransfer] = useState(false);

  const [contactDialogOpen, setContactDialogOpen] = useState(false);
  const [editingContactId, setEditingContactId] = useState(null);
  const [newContactName, setNewContactName] = useState('');
  const [newContactDesignation, setNewContactDesignation] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactAltPhone, setNewContactAltPhone] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactIsPrimary, setNewContactIsPrimary] = useState(false);
  const [savingContact, setSavingContact] = useState(false);

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editOrgName, setEditOrgName] = useState('');
  const [editContactNumber, setEditContactNumber] = useState('');
  const [editOrgType, setEditOrgType] = useState('');
  const [editIndustry, setEditIndustry] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editLeadSource, setEditLeadSource] = useState('');
  const [editRemarks, setEditRemarks] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [whatsAppDialogOpen, setWhatsAppDialogOpen] = useState(false);
  const [whatsAppRecipientType, setWhatsAppRecipientType] = useState('contact'); // 'contact' | 'sales_agent'
  const [whatsAppRecipientPhone, setWhatsAppRecipientPhone] = useState('');
  const [whatsAppMessage, setWhatsAppMessage] = useState('');
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);

  // Fetch all lead details
  const fetchLeadDetails = useCallback(
    async (showLoading = true) => {
      if (!leadId) return;
      if (showLoading) setLoading(true);
      else setRefreshing(true);
      setError(null);

      try {
        const [leadRes, contactsRes, callsRes, actsRes, demosRes, walkInsRes, salesFuRes] =
          await Promise.allSettled([
            getLead(leadId),
            getLeadContacts(leadId),
            listCallLogs(leadId),
            listActivities(leadId),
            listDemos(leadId),
            listWalkIns(leadId),
            listSalesFollowUps(leadId),
          ]);

        if (leadRes.status === 'fulfilled' && leadRes.value) {
          setLead(leadRes.value);
        } else if (leadRes.status === 'rejected') {
          throw leadRes.reason;
        }

        if (contactsRes.status === 'fulfilled') setContacts(contactsRes.value || []);
        if (callsRes.status === 'fulfilled') setCallLogs(callsRes.value || []);
        if (actsRes.status === 'fulfilled') setActivities(actsRes.value || []);
        if (demosRes.status === 'fulfilled') setDemos(demosRes.value || []);
        if (walkInsRes.status === 'fulfilled') setWalkIns(walkInsRes.value || []);
        if (salesFuRes.status === 'fulfilled') setSalesFollowUps(salesFuRes.value || []);
      } catch (err) {
        console.error('Failed to load lead details in drawer:', err);
        setError(err.response?.data?.message || err.message || 'Failed to load hospital details.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [leadId]
  );

  // Fetch agents list for assignments/transfers
  useEffect(() => {
    if (open) {
      getActiveAgents()
        .then((agents) => setActiveAgents(agents || []))
        .catch(() => {});
    }
  }, [open]);

  // Initial load when opened
  useEffect(() => {
    if (open && leadId) {
      // If initialLead is passed, set it as optimistic data
      if (initialLead) {
        setLead((prev) => (prev?._id === leadId ? prev : initialLead));
      } else {
        setLead(null);
      }
      setCurrentTab(typeof initialTab === 'number' ? initialTab : 0);
      fetchLeadDetails(true);
    } else {
      setLead(null);
      setContacts([]);
      setCallLogs([]);
      setActivities([]);
      setDemos([]);
      setWalkIns([]);
      setSalesFollowUps([]);
      setExpandedRemarks({});
      setError(null);
    }
  }, [open, leadId, initialLead, initialTab, fetchLeadDetails]);

  // Listen for global lead updates (e.g., from AddCallLogModal or transfer)
  useEffect(() => {
    if (!open || !leadId) return;
    const handleRemoteLeadUpdated = (e) => {
      const updatedId = e.detail?.leadId;
      if (updatedId && String(updatedId) === String(leadId)) {
        fetchLeadDetails(false);
      }
    };
    window.addEventListener('telecrm:lead-updated', handleRemoteLeadUpdated);
    return () => {
      window.removeEventListener('telecrm:lead-updated', handleRemoteLeadUpdated);
    };
  }, [open, leadId, fetchLeadDetails]);

  // Display object: merges real lead or initialLead
  const currentLead = lead || initialLead;

  // Primary contact
  const primaryContact = useMemo(() => {
    if (currentLead?.primaryContact && typeof currentLead.primaryContact === 'object') {
      return currentLead.primaryContact;
    }
    const found = contacts.find((c) => c.isPrimary);
    if (found) return found;
    if (contacts.length > 0) return contacts[0];
    return null;
  }, [currentLead, contacts]);

  const contactPhone = primaryContact?.phone || currentLead?.phone || '';
  const contactName = primaryContact?.name || currentLead?.contactName || 'Primary Contact';
  const contactDesignation = primaryContact?.designation || '';

  // Copy phone handler
  const handleCopyPhone = (e) => {
    if (e) e.stopPropagation();
    if (!contactPhone) return;
    navigator.clipboard.writeText(contactPhone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  // Call History Remarks expand/collapse state
  const [expandedRemarks, setExpandedRemarks] = useState({});
  const toggleExpandRemark = (id) => {
    setExpandedRemarks((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Comprehensive chronological calling history / pipeline (newest call first)
  const combinedCallHistory = useMemo(() => {
    const map = new Map();

    // 1. Process CallLog records (authoritative)
    (callLogs || []).forEach((cl) => {
      if (!cl) return;
      const key = String(cl._id);
      map.set(key, {
        _id: cl._id,
        calledAt: cl.calledAt || cl.createdAt,
        disposition: cl.disposition || 'Call',
        remark: cl.remark || '',
        leadTemperature: cl.leadTemperature || null,
        followUpAt: cl.followUpAt || null,
        user: cl.user,
        calledContact: cl.calledContact,
        source: 'callLog',
      });
    });

    // 2. Cross-reference LeadActivity records for any calls
    (activities || []).forEach((act) => {
      if (!act || !act.action?.includes('Call')) return;
      const callLogId = act.metadata?.callLogId ? String(act.metadata.callLogId) : null;
      if (callLogId && map.has(callLogId)) {
        const existing = map.get(callLogId);
        if (!existing.followUpAt && act.metadata?.followUpAt) {
          existing.followUpAt = act.metadata.followUpAt;
        }
        if (!existing.leadTemperature && act.metadata?.leadTemperature) {
          existing.leadTemperature = act.metadata.leadTemperature;
        }
      } else {
        const idKey = callLogId || String(act._id);
        if (!map.has(idKey)) {
          map.set(idKey, {
            _id: act._id,
            calledAt: act.createdAt,
            disposition:
              act.metadata?.disposition ||
              act.details?.match(/disposition "([^"]+)"/)?.[1] ||
              'Call',
            remark:
              act.details?.match(/Remark: (.*)$/)?.[1] ||
              act.details ||
              '',
            leadTemperature: act.metadata?.leadTemperature || null,
            followUpAt: act.metadata?.followUpAt || null,
            user: act.performedBy
              ? {
                  fullName:
                    act.performedByName ||
                    (typeof act.performedBy === 'object' ? act.performedBy.fullName : 'Agent'),
                }
              : null,
            calledContact: null,
            source: 'activity',
          });
        }
      }
    });

    // Sort newest call first
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.calledAt || 0) - new Date(a.calledAt || 0)
    );
  }, [callLogs, activities]);

  // Notify parent of updates
  const notifyUpdated = (updatedLead) => {
    if (updatedLead) {
      setLead(updatedLead);
    }
    if (onLeadUpdated) onLeadUpdated(updatedLead || currentLead);
    fetchLeadDetails(false);
  };

  // ===================== ACTION HANDLERS =====================

  // 1. Log Call (Exact matching Add Call Log Modal)
  const handleOpenCallDialog = () => {
    const leadToLog = currentLead || { _id: leadId };
    if (onOpenCallLog) {
      onOpenCallLog(leadToLog, { contacts });
      return;
    }
    setCallError(null);
    const prim = primaryContact || contacts[0];
    const followUpSplit = currentLead?.nextFollowUpAt
      ? splitDateAnd24HTime(currentLead.nextFollowUpAt)
      : { date: '', time: '' };
    setCallData({
      calledContactId: prim?._id || '',
      calledContactName: prim?.name || '',
      calledContactPhone: prim?.phone || contactPhone || '',
      callDate: formatDateToYYYYMMDD(new Date()),
      callTime: formatTimeTo24H(new Date()),
      leadTemperature: currentLead?.leadTemperature || currentLead?.temperature || '',
      disposition: currentLead?.latestDisposition || '',
      remark: '',
      followUpDate: followUpSplit.date || '',
      followUpTime: followUpSplit.time || '',
      existingSoftwareUsed: currentLead?.existingSoftwareUsed || 'Unknown',
      softwareName: currentLead?.softwareName || '',
    });
    setCallLogOpen(true);
  };

  const handleSaveCallLog = async () => {
    setCallError(null);
    if (!callData.calledContactId && !callData.calledContactName) {
      setCallError('Please select or type a contact person');
      return;
    }
    if (!callData.callDate) {
      setCallError('Call Date is required');
      return;
    }
    if (!callData.callTime) {
      setCallError('Call Time is required');
      return;
    }
    if (!callData.disposition) {
      setCallError('Disposition is required');
      return;
    }
    if (!callData.remark) {
      setCallError('Call Remark is required');
      return;
    }
    setSavingCall(true);
    try {
      const calledAt = combineDateAndTime(callData.callDate, callData.callTime) || new Date().toISOString();
      const followUpAt = callData.followUpDate
        ? combineDateAndTime(callData.followUpDate, callData.followUpTime || '10:00')
        : undefined;

      await createCallLog(currentLead._id, {
        calledContactId: callData.calledContactId || undefined,
        calledContactName: callData.calledContactName || undefined,
        calledContactPhone: callData.calledContactPhone || undefined,
        calledAt,
        leadTemperature: callData.leadTemperature || undefined,
        disposition: callData.disposition,
        remark: callData.remark,
        followUpAt,
        existingSoftwareUsed: callData.existingSoftwareUsed || undefined,
        softwareName: callData.softwareName || undefined,
      });
      setCallLogOpen(false);
      notifyUpdated();
    } catch (err) {
      setCallError(err.response?.data?.message || 'Unable to save call log');
    } finally {
      setSavingCall(false);
    }
  };

  // 2. Reschedule Follow-up
  const handleOpenRescheduleDialog = () => {
    const leadSnap = currentLead
      ? { ...currentLead, _id: currentLead._id || leadId }
      : leadId
      ? { _id: leadId }
      : null;
    setRescheduleLeadSnapshot(leadSnap);
    setRescheduleError(null);

    const defaultDate = leadSnap?.nextFollowUpAt
      ? new Date(leadSnap.nextFollowUpAt)
      : new Date(Date.now() + 86400000);
    const split = splitDateAnd24HTime(defaultDate);
    setRescheduleDate(split.date || formatDateToYYYYMMDD(defaultDate));
    setRescheduleTime(split.time || '10:00');
    setRescheduleRemark('');
    setRescheduleDialogOpen(true);
  };

  const handleSaveReschedule = async () => {
    if (savingReschedule) return;
    setRescheduleError(null);
    const targetLead = rescheduleLeadSnapshot || currentLead;
    const targetLeadId = targetLead?._id || leadId;
    if (!targetLeadId) {
      setRescheduleError('Lead context is missing. Please reopen the hospital details.');
      return;
    }
    if (!rescheduleDate || !/^\d{4}-\d{2}-\d{2}/.test(String(rescheduleDate))) {
      setRescheduleError('Please select or enter a valid Follow-up Date.');
      return;
    }
    setSavingReschedule(true);
    try {
      const res = await rescheduleFollowUp(targetLeadId, {
        followUpDate: rescheduleDate,
        followUpTime: rescheduleTime || '10:00',
        remarks: rescheduleRemark,
      });
      setRescheduleDialogOpen(false);
      notifyUpdated(res?.lead);
      window.dispatchEvent(
        new CustomEvent('telecrm:lead-updated', {
          detail: { leadId: targetLeadId, lead: res?.lead || targetLead },
        })
      );
    } catch (err) {
      setRescheduleError(
        err.response?.data?.errors?.[0]?.msg ||
        err.response?.data?.message ||
        'Failed to reschedule follow-up'
      );
    } finally {
      setSavingReschedule(false);
    }
  };

  // 3. Complete Follow-up
  const handleCompleteFollowUp = async () => {
    if (!window.confirm('Mark this follow-up as completed?')) return;
    try {
      const res = await completeFollowUp(currentLead._id, { remark: 'Completed from hospital details' });
      notifyUpdated(res?.lead);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to complete follow-up');
    }
  };

  // Helper: Build appropriate WhatsApp message for selected recipient mode
  const buildDemoShareMessage = (mode, agentId, demoItem, leadObj) => {
    const targetLead = leadObj || demoLeadSnapshot || currentLead;
    const dDate = demoItem?.demoDate || demoDate;
    const dTime = demoItem?.demoTime || demoTime;
    const dRemarks = demoItem?.remarks !== undefined ? demoItem.remarks : demoRemarks;
    const dMaps = demoItem?.googleMapsUrl || '';

    if (mode === 'agent') {
      const agentObj = activeAgents.find((a) => a._id === agentId);
      const agentName = agentObj?.fullName || agentObj?.username || 'Sales Agent';
      return generateDemoWhatsAppMessage({
        hospitalName: targetLead?.organizationName,
        address: targetLead?.address,
        demoDate: dDate,
        demoTime: dTime,
        salesAgentName: agentName,
        contactPerson: targetLead?.primaryContact?.name || contactName,
        contactPhone: targetLead?.primaryContact?.phone || contactPhone,
        remarks: dRemarks,
        googleMapsUrl: dMaps,
        lead: targetLead,
      });
    }

    return generateCustomerDemoInvitationMessage({
      hospitalName: targetLead?.organizationName,
      demoDate: dDate,
      demoTime: dTime,
      googleMapsUrl: dMaps,
      remarks: dRemarks,
      lead: targetLead,
    });
  };

  // Helper: Initialize recipient state from lead/contacts
  const initDemoShareRecipient = (leadObj) => {
    const availableContacts = contacts.length > 0 ? contacts : (leadObj?.contacts || []);
    const prim = availableContacts.find((c) => c.isPrimary) || leadObj?.primaryContact || availableContacts[0];
    const hospitalPhone = leadObj?.phone || leadObj?.contactPhone || contactPhone || '';

    setDemoShareError(null);
    setDemoShareManualPhone('');
    setDemoShareAgentId('');
    if (prim && prim._id) {
      setDemoShareRecipientMode('contact');
      setDemoShareContactId(prim._id);
    } else if (hospitalPhone) {
      setDemoShareRecipientMode('hospital');
      setDemoShareContactId('');
    } else {
      setDemoShareRecipientMode('manual');
      setDemoShareContactId('');
    }
  };

  // Helper: Resolve currently selected recipient (never falls back to hospital default if manual or agent mode is active)
  const resolveSelectedDemoRecipient = () => {
    const targetLead = demoLeadSnapshot || currentLead;
    const availableContacts = contacts.length > 0 ? contacts : (targetLead?.contacts || []);
    const hospitalPhone = targetLead?.phone || targetLead?.contactPhone || contactPhone || '';

    if (demoShareRecipientMode === 'manual') {
      return {
        name: 'Manual WhatsApp Number',
        phone: demoShareManualPhone,
        isManual: true,
        isAgent: false,
      };
    }

    if (demoShareRecipientMode === 'agent') {
      const agentObj = activeAgents.find((a) => a._id === demoShareAgentId);
      const safePhone = agentObj?.phone && !String(agentObj.phone).includes('@') ? agentObj.phone : '';
      return {
        name: agentObj ? `${agentObj.fullName || agentObj.username} (${agentObj.agentRole || 'Agent'})` : 'Sales Agent',
        phone: safePhone,
        isManual: false,
        isAgent: true,
      };
    }

    if (demoShareRecipientMode === 'hospital') {
      return {
        name: targetLead?.organizationName ? `${targetLead.organizationName} (Primary)` : 'Primary Hospital Number',
        phone: hospitalPhone,
        isManual: false,
        isAgent: false,
      };
    }

    const selectedContact =
      availableContacts.find((c) => c._id === demoShareContactId) ||
      targetLead?.primaryContact ||
      primaryContact ||
      availableContacts[0];

    if (selectedContact) {
      return {
        name: selectedContact.name || 'Contact Person',
        phone: selectedContact.phone || '',
        isManual: false,
        isAgent: false,
      };
    }

    return {
      name: targetLead?.organizationName || 'Hospital',
      phone: hospitalPhone,
      isManual: false,
      isAgent: false,
    };
  };

  // 4. Schedule Demo
  const handleOpenDemoDialog = () => {
    const leadSnapshot = currentLead
      ? {
          ...currentLead,
          _id: currentLead._id || leadId,
          contacts: [...contacts],
          primaryContact: primaryContact || currentLead.primaryContact || null,
          contactPhone: contactPhone || currentLead.phone || '',
        }
      : leadId
      ? { _id: leadId, contacts: [...contacts] }
      : null;

    setDemoLeadSnapshot(leadSnapshot);
    setEditingDemoId(null);

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    setDemoDate(formatDateToYYYYMMDD(tomorrow));
    setDemoTime('11:00');
    // Preselect current sales agent (unwrap if populated object) or first sales agent
    const salesAgents = activeAgents.filter(
      (a) => a.agentRole && a.agentRole.toLowerCase().includes('sales')
    );
    const rawAgent = leadSnapshot?.latestDemo?.salesAgent;
    const existingAgentId = rawAgent && typeof rawAgent === 'object' ? (rawAgent._id || rawAgent.id) : rawAgent;
    setDemoSalesAgent(existingAgentId || salesAgents[0]?._id || activeAgents[0]?._id || currentUser?._id || '');
    setDemoRemarks('');
    const mapsRes = resolveHospitalMapsLink(leadSnapshot);
    setDemoGoogleMapsUrl(mapsRes?.isAvailable && mapsRes.url ? mapsRes.url : '');
    setDemoError(null);
    setScheduledDemoResult(null);
    initDemoShareRecipient(leadSnapshot);
    setDemoDialogOpen(true);
  };

  // Open Demo Dialog in Edit / Change Date mode for an existing Demo
  const handleOpenEditDemoDialog = (demoItem) => {
    const leadSnapshot = currentLead
      ? {
          ...currentLead,
          _id: currentLead._id || leadId,
          contacts: [...contacts],
          primaryContact: primaryContact || currentLead.primaryContact || null,
          contactPhone: contactPhone || currentLead.phone || '',
        }
      : leadId
      ? { _id: leadId, contacts: [...contacts] }
      : null;

    setDemoLeadSnapshot(leadSnapshot);
    setEditingDemoId(demoItem?._id || null);

    const split = demoItem?.demoDate ? splitDateAnd24HTime(demoItem.demoDate) : { date: '', time: '' };
    setDemoDate(split.date || (demoItem?.demoDate ? formatDateToYYYYMMDD(new Date(demoItem.demoDate)) : formatDateToYYYYMMDD(new Date())));
    setDemoTime(demoItem?.demoTime || '11:00');

    const rawAgent = demoItem?.salesAgent || leadSnapshot?.latestDemo?.salesAgent;
    const existingAgentId = rawAgent && typeof rawAgent === 'object' ? (rawAgent._id || rawAgent.id) : rawAgent;
    setDemoSalesAgent(existingAgentId || activeAgents[0]?._id || currentUser?._id || '');
    setDemoRemarks(demoItem?.remarks || '');

    const mapsRes = resolveHospitalMapsLink(leadSnapshot);
    const resolvedMaps =
      (typeof demoItem?.googleMapsUrl === 'string' && /^https?:\/\//i.test(demoItem.googleMapsUrl)
        ? demoItem.googleMapsUrl
        : '') || (mapsRes?.isAvailable && mapsRes.url ? mapsRes.url : '');
    setDemoGoogleMapsUrl(resolvedMaps);

    setDemoError(null);
    setScheduledDemoResult(null);
    initDemoShareRecipient(leadSnapshot);
    setDemoDialogOpen(true);
  };

  // Open WhatsApp Share step directly for an existing Demo from Demo History
  const handleOpenShareDemoModal = (demoItem) => {
    const leadSnapshot = currentLead
      ? {
          ...currentLead,
          _id: currentLead._id || leadId,
          contacts: [...contacts],
          primaryContact: primaryContact || currentLead.primaryContact || null,
          contactPhone: contactPhone || currentLead.phone || '',
        }
      : leadId
      ? { _id: leadId, contacts: [...contacts] }
      : null;

    setDemoLeadSnapshot(leadSnapshot);
    setDemoError(null);
    initDemoShareRecipient(leadSnapshot);

    const mapsRes = resolveHospitalMapsLink(leadSnapshot);
    const resolvedMaps =
      (typeof demoItem?.googleMapsUrl === 'string' && /^https?:\/\//i.test(demoItem.googleMapsUrl)
        ? demoItem.googleMapsUrl
        : '') || (mapsRes?.isAvailable && mapsRes.url ? mapsRes.url : '');

    const resultObj = {
      demo: demoItem,
      demoDate: demoItem?.demoDate,
      demoTime: demoItem?.demoTime,
      remarks: demoItem?.remarks || '',
      googleMapsUrl: resolvedMaps,
    };
    setScheduledDemoResult(resultObj);
    setDemoShareMessage(buildDemoShareMessage('contact', '', resultObj, leadSnapshot));
    setDemoDialogOpen(true);
  };

  const handleSaveDemo = async () => {
    if (savingDemo) return;
    setDemoError(null);

    const targetLead = demoLeadSnapshot || currentLead;
    const targetLeadId = targetLead?._id || leadId;

    if (!targetLeadId) {
      setDemoError('Lead context is missing. Please reopen the hospital details.');
      return;
    }
    if (!demoSalesAgent) {
      setDemoError('Please select an Assigned Sales Agent.');
      return;
    }
    if (!demoDate || !/^\d{4}-\d{2}-\d{2}/.test(String(demoDate))) {
      setDemoError('Please select a valid Demo Date.');
      return;
    }
    if (!demoTime || !String(demoTime).trim()) {
      setDemoError('Please enter a Demo Time.');
      return;
    }

    const trimmedMaps = typeof demoGoogleMapsUrl === 'string' ? demoGoogleMapsUrl.trim() : '';
    if (trimmedMaps && (!/^https?:\/\//i.test(trimmedMaps) || trimmedMaps.includes('[object'))) {
      setDemoError('Please enter a valid Google Maps URL starting with http:// or https://, or leave it blank.');
      return;
    }

    setSavingDemo(true);
    try {
      const res = editingDemoId
        ? await updateDemoStatus(targetLeadId, editingDemoId, {
            status: 'Planned',
            demoDate,
            demoTime: String(demoTime).trim(),
            remarks: (demoRemarks || '').trim(),
          })
        : await createDemo(targetLeadId, {
            demoDate,
            demoTime: String(demoTime).trim(),
            salesAgent: demoSalesAgent,
            remarks: (demoRemarks || '').trim(),
            googleMapsUrl: trimmedMaps || undefined,
          });

      const savedDemo = res?.demo || res?.data?.demo || {};
      const resolvedMaps =
        (typeof res?.googleMapsUrl === 'string' && /^https?:\/\//i.test(res.googleMapsUrl) ? res.googleMapsUrl : '') ||
        trimmedMaps;

      const resultObj = {
        demo: savedDemo,
        demoDate: savedDemo.demoDate || demoDate,
        demoTime: savedDemo.demoTime || String(demoTime).trim(),
        remarks: savedDemo.remarks ?? (demoRemarks || '').trim(),
        googleMapsUrl: resolvedMaps,
      };
      setScheduledDemoResult(resultObj);
      setDemoShareMessage(buildDemoShareMessage(demoShareRecipientMode, demoShareAgentId, resultObj, targetLead));

      notifyUpdated();
      window.dispatchEvent(
        new CustomEvent('telecrm:lead-updated', {
          detail: { leadId: targetLeadId, lead: targetLead },
        })
      );
    } catch (err) {
      const backendErr =
        err.response?.data?.errors?.[0]?.msg ||
        err.response?.data?.message ||
        'Failed to schedule demo';
      setDemoError(backendErr);
    } finally {
      setSavingDemo(false);
    }
  };

  const handleShareDemoWhatsApp = async (demoItem) => {
    setDemoShareError(null);
    const targetLead = demoLeadSnapshot || currentLead;
    const targetLeadId = targetLead?._id || leadId;
    const recipient = resolveSelectedDemoRecipient();

    const norm = normalizeWhatsAppPhone(recipient.phone);
    if (!norm.isValid) {
      setDemoShareError(
        norm.error || 'Please enter or select a valid WhatsApp phone number (at least 10 digits).'
      );
      return;
    }

    const message =
      (demoShareMessage && demoShareMessage.trim()) ||
      buildDemoShareMessage(demoShareRecipientMode, demoShareAgentId, demoItem, targetLead);

    const urlRes = openWhatsAppChat(norm.normalized, message);
    if (!urlRes.success) {
      setDemoShareError(urlRes.error || 'Unable to open WhatsApp with this phone number.');
      return;
    }

    if (targetLeadId) {
      try {
        await sendWhatsAppActivity(targetLeadId, {
          phone: norm.normalized,
          message,
          recipientType: recipient.isAgent ? 'sales_agent' : 'contact',
        });
        notifyUpdated();
      } catch (_) {
        // WhatsApp tab opened cleanly; non-blocking activity log error
      }
    }
  };

  // 5. Record Walk-in
  const handleOpenWalkInDialog = () => {
    setWalkInDate(formatDateToYYYYMMDD(new Date()));
    setWalkInTime('11:00');
    const salesAgents = activeAgents.filter(
      (a) => a.agentRole && a.agentRole.toLowerCase().includes('sales')
    );
    setWalkInSalesAgent(currentLead?.latestWalkIn?.salesAgent || salesAgents[0]?._id || '');
    setWalkInRemarks('');
    setWalkInDialogOpen(true);
  };

  const handleSaveWalkIn = async () => {
    if (!walkInDate || !walkInSalesAgent) {
      alert('Please select Walk-in Date and Sales Agent.');
      return;
    }
    setSavingWalkIn(true);
    try {
      await createWalkIn(currentLead._id, {
        walkInDate,
        walkInTime,
        salesAgent: walkInSalesAgent,
        remark: walkInRemarks,
      });
      setWalkInDialogOpen(false);
      notifyUpdated();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to record walk-in');
    } finally {
      setSavingWalkIn(false);
    }
  };

  // 6. Close Won / Lost
  const handleOpenCloseDialog = (mode) => {
    setCloseMode(mode);
    setDealValue('');
    setProduct('TeleCRM Solution');
    setLostReason('Not Interested');
    setClosingRemark('');
    setCloseDialogOpen(true);
  };

  const handleSaveClose = async () => {
    setSavingClose(true);
    try {
      if (closeMode === 'won') {
        await closeWon(currentLead._id, {
          dealValue: Number(dealValue) || 0,
          product,
          remark: closingRemark,
        });
      } else {
        await closeLost(currentLead._id, {
          lostReason,
          remark: closingRemark,
        });
      }
      setCloseDialogOpen(false);
      notifyUpdated();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to close lead');
    } finally {
      setSavingClose(false);
    }
  };

  // 6b. Quick Close Lead (sets status to "Closed")
  const [closingQuickLead, setClosingQuickLead] = useState(false);
  const handleQuickCloseLead = async () => {
    if (!currentLead?._id || closingQuickLead) return;
    if (!window.confirm(`Mark "${currentLead.organizationName || 'this lead'}" as Closed? The lead record and history will be preserved.`)) {
      return;
    }
    setClosingQuickLead(true);
    try {
      const res = await updateLead(currentLead._id, { status: 'Closed', closureStatus: 'Closed' });
      const updated = res?.lead || { ...currentLead, status: 'Closed', closureStatus: 'Closed' };
      setLead(updated);
      notifyUpdated(updated);
      window.dispatchEvent(
        new CustomEvent('telecrm:lead-updated', {
          detail: { leadId: currentLead._id, lead: updated },
        })
      );
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to close lead');
    } finally {
      setClosingQuickLead(false);
    }
  };

  // 7. Reopen / Undo Close Lead
  const [reopeningLead, setReopeningLead] = useState(false);
  const handleReopen = async () => {
    if (!currentLead?._id || reopeningLead) return;
    if (!window.confirm('Undo closure and reopen this lead to OPEN status?')) return;
    setReopeningLead(true);
    try {
      const res = await reopenLead(currentLead._id, { remarks: 'Reopened (undo close/lost) from hospital details' });
      const updated = res?.lead || { ...currentLead, status: 'OPEN', closureStatus: 'OPEN', closedBy: null, closedAt: null };
      setLead(updated);
      notifyUpdated(updated);
      window.dispatchEvent(
        new CustomEvent('telecrm:lead-updated', {
          detail: { leadId: currentLead._id, lead: updated },
        })
      );
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to reopen lead');
    } finally {
      setReopeningLead(false);
    }
  };

  // 8. Transfer Lead
  const handleOpenTransferDialog = () => {
    setTransferTargetAgent('');
    setTransferReason('Workload rebalancing');
    setTransferRemarks('');
    setTransferDialogOpen(true);
  };

  const handleSaveTransfer = async () => {
    if (!transferTargetAgent) {
      alert('Please select the new agent.');
      return;
    }
    setSavingTransfer(true);
    try {
      await transferLead(currentLead._id, {
        newOwnerId: transferTargetAgent,
        reason: transferReason,
        remarks: transferRemarks,
      });
      setTransferDialogOpen(false);
      notifyUpdated();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to transfer lead');
    } finally {
      setSavingTransfer(false);
    }
  };

  // 9. Edit Basic Details
  const handleOpenEditDialog = () => {
    setEditOrgName(currentLead?.organizationName || '');
    setEditContactNumber(contactPhone || currentLead?.contactNumber || currentLead?.phone || '');
    setEditOrgType(currentLead?.organizationType || 'Hospital');
    setEditIndustry(currentLead?.industry || 'Healthcare');
    setEditAddress(currentLead?.address || '');
    setEditLeadSource(currentLead?.leadSource || 'Google');
    setEditRemarks(currentLead?.remarks || '');
    setEditDialogOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!editOrgName) {
      alert('Hospital name is required.');
      return;
    }
    setSavingEdit(true);
    try {
      const trimmedPhone = (editContactNumber || '').trim();
      await updateLead(currentLead._id, {
        organizationName: editOrgName,
        ...(trimmedPhone ? { contactNumber: trimmedPhone, phone: trimmedPhone } : {}),
        organizationType: editOrgType,
        industry: editIndustry,
        address: editAddress,
        leadSource: editLeadSource,
        remarks: editRemarks,
      });
      if (trimmedPhone && primaryContact?._id && trimmedPhone !== primaryContact.phone) {
        try {
          await updateContact(currentLead._id, primaryContact._id, { phone: trimmedPhone });
        } catch (_) {}
      }
      setEditDialogOpen(false);
      notifyUpdated();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update hospital details');
    } finally {
      setSavingEdit(false);
    }
  };

  // 10. Add / Edit Contact
  const handleOpenContactDialog = () => {
    setEditingContactId(null);
    setNewContactName('');
    setNewContactDesignation('');
    setNewContactPhone('');
    setNewContactAltPhone('');
    setNewContactEmail('');
    setNewContactIsPrimary(contacts.length === 0);
    setContactDialogOpen(true);
  };

  const handleOpenEditContactDialog = (contactObj) => {
    setEditingContactId(contactObj?._id || null);
    setNewContactName(contactObj?.name || (contactName === 'Primary Contact' ? '' : contactName) || '');
    setNewContactDesignation(contactObj?.designation || '');
    setNewContactPhone(contactObj?.phone || contactPhone || '');
    setNewContactAltPhone(contactObj?.altPhone || '');
    setNewContactEmail(contactObj?.email || '');
    setNewContactIsPrimary(Boolean(contactObj?.isPrimary || !contactObj?._id));
    setContactDialogOpen(true);
  };

  const handleSaveContact = async () => {
    if (!newContactName.trim() || !newContactPhone.trim()) {
      alert('Contact Name and Phone are required.');
      return;
    }
    setSavingContact(true);
    try {
      const trimmedPhone = newContactPhone.trim();
      if (editingContactId) {
        await updateContact(currentLead._id, editingContactId, {
          name: newContactName.trim(),
          designation: newContactDesignation.trim(),
          phone: trimmedPhone,
          altPhone: newContactAltPhone.trim(),
          email: newContactEmail.trim(),
        });
        const wasPrimary = contacts.find((c) => c._id === editingContactId)?.isPrimary;
        if (newContactIsPrimary && !wasPrimary) {
          await setPrimaryContact(currentLead._id, editingContactId);
        }
        if (newContactIsPrimary || wasPrimary || editingContactId === primaryContact?._id) {
          await updateLead(currentLead._id, { contactNumber: trimmedPhone, phone: trimmedPhone });
        }
      } else {
        await addContact(currentLead._id, {
          name: newContactName.trim(),
          designation: newContactDesignation.trim(),
          phone: trimmedPhone,
          altPhone: newContactAltPhone.trim(),
          email: newContactEmail.trim(),
          isPrimary: newContactIsPrimary,
        });
        if (newContactIsPrimary) {
          await updateLead(currentLead._id, { contactNumber: trimmedPhone, phone: trimmedPhone });
        }
      }
      setContactDialogOpen(false);
      setEditingContactId(null);
      notifyUpdated();
    } catch (err) {
      alert(err.response?.data?.message || (editingContactId ? 'Failed to update contact' : 'Failed to add contact'));
    } finally {
      setSavingContact(false);
    }
  };

  // 11. WhatsApp
  const handleOpenWhatsAppDialog = (target = 'contact') => {
    const resolvedTarget = target === 'sales_agent' ? 'sales_agent' : 'contact';
    setWhatsAppRecipientType(resolvedTarget);
    if (resolvedTarget === 'contact') {
      const norm = normalizeWhatsAppPhone(contactPhone);
      setWhatsAppRecipientPhone(norm.normalized || (typeof contactPhone === 'string' ? contactPhone : ''));
      const text = `Hello ${contactName || 'Sir/Madam'},\nGreetings from OrangeVC TeleCRM.\nRegarding ${currentLead?.organizationName || 'your hospital'}...`;
      setWhatsAppMessage(text);
    } else {
      // Sales Agent template
      const template = generateSalesAgentTemplate(currentLead);
      setWhatsAppMessage(template);
      // Try to find sales agent's phone
      const salesAgentId = currentLead?.latestDemo?.salesAgent || currentLead?.latestWalkIn?.salesAgent;
      const agentObj = activeAgents.find((a) => a._id === salesAgentId);
      const norm = normalizeWhatsAppPhone(agentObj?.phone || '');
      setWhatsAppRecipientPhone(norm.normalized || '');
    }
    setWhatsAppDialogOpen(true);
  };

  const handleSendWhatsApp = async () => {
    const urlRes = createWhatsAppUrl(whatsAppRecipientPhone, whatsAppMessage);
    if (!urlRes.success) {
      alert(urlRes.error || 'Valid recipient phone number is required for WhatsApp.');
      return;
    }

    setSendingWhatsApp(true);
    try {
      openWhatsAppChat(whatsAppRecipientPhone, whatsAppMessage);
      await sendWhatsAppActivity(currentLead._id, {
        phone: whatsAppRecipientPhone,
        message: whatsAppMessage,
        recipientType: whatsAppRecipientType,
      });
      setWhatsAppDialogOpen(false);
      notifyUpdated();
    } catch (err) {
      // WhatsApp tab is already opened cleanly; close modal even if activity log API fails
      setWhatsAppDialogOpen(false);
    } finally {
      setSendingWhatsApp(false);
    }
  };

  // Navigate to full page
  const handleNavigateFullPage = () => {
    if (!currentLead?._id) return;
    onClose();
    navigate(`/leads/${currentLead._id}`);
  };

  // Maps link
  const mapsLink = useMemo(() => {
    if (!currentLead) return null;
    const res = resolveHospitalMapsLink(currentLead);
    return res?.isAvailable && res.url ? res.url : null;
  }, [currentLead]);

  return (
    <>
      <Drawer
        anchor="right"
        open={open}
        onClose={() => {
          if (
            demoDialogOpen ||
            walkInDialogOpen ||
            rescheduleDialogOpen ||
            closeDialogOpen ||
            transferDialogOpen ||
            editDialogOpen ||
            contactDialogOpen ||
            whatsAppDialogOpen ||
            leadActionOpen
          ) {
            return;
          }
          if (onClose) onClose();
        }}
        sx={{
          zIndex: 1400,
          '& .MuiBackdrop-root': {
            bgcolor: 'rgba(15, 23, 42, 0.35)',
          },
        }}
        PaperProps={{
          sx: isMobile
            ? {
                width: '100vw',
                maxWidth: '100vw',
                height: '100vh',
                bgcolor: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
              }
            : {
                position: 'fixed',
                top: layout.y,
                left: layout.x,
                width: layout.width,
                height: layout.height,
                right: 'auto',
                bottom: 'auto',
                maxWidth: '100vw',
                maxHeight: '100vh',
                bgcolor: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                boxShadow: layout.isCustomized
                  ? '0 24px 60px rgba(15, 23, 42, 0.32), 0 0 0 1px rgba(226, 232, 240, 0.9)'
                  : '-8px 0 32px rgba(15, 23, 42, 0.16)',
                borderRadius: layout.isCustomized ? 2.5 : 0,
                overflow: 'hidden',
                transition: isDragging || isResizing ? 'none' : 'box-shadow 0.2s ease, border-radius 0.2s ease',
              },
        }}
      >
        {/* ===================== 8-DIRECTION RESIZE HANDLES ===================== */}
        {!isMobile && (
          <>
            {/* Left Edge (w) */}
            <Box
              onPointerDown={(e) => handleResizeStart(e, 'w')}
              sx={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: 8,
                height: '100%',
                cursor: 'ew-resize',
                zIndex: 50,
                transition: 'background-color 0.15s ease',
                '&:hover': { bgcolor: 'rgba(234, 88, 12, 0.25)' },
              }}
            />
            {/* Right Edge (e) */}
            <Box
              onPointerDown={(e) => handleResizeStart(e, 'e')}
              sx={{
                position: 'absolute',
                top: 0,
                right: 0,
                width: 8,
                height: '100%',
                cursor: 'ew-resize',
                zIndex: 50,
                transition: 'background-color 0.15s ease',
                '&:hover': { bgcolor: 'rgba(234, 88, 12, 0.25)' },
              }}
            />
            {/* Top Edge (n) */}
            <Box
              onPointerDown={(e) => handleResizeStart(e, 'n')}
              sx={{
                position: 'absolute',
                top: 0,
                left: 10,
                right: 10,
                height: 8,
                cursor: 'ns-resize',
                zIndex: 50,
                transition: 'background-color 0.15s ease',
                '&:hover': { bgcolor: 'rgba(234, 88, 12, 0.25)' },
              }}
            />
            {/* Bottom Edge (s) */}
            <Box
              onPointerDown={(e) => handleResizeStart(e, 's')}
              sx={{
                position: 'absolute',
                bottom: 0,
                left: 10,
                right: 10,
                height: 8,
                cursor: 'ns-resize',
                zIndex: 50,
                transition: 'background-color 0.15s ease',
                '&:hover': { bgcolor: 'rgba(234, 88, 12, 0.25)' },
              }}
            />
            {/* Top-Left Corner (nw) */}
            <Box
              onPointerDown={(e) => handleResizeStart(e, 'nw')}
              sx={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: 14,
                height: 14,
                cursor: 'nwse-resize',
                zIndex: 51,
                borderRadius: '4px 0 0 0',
                '&:hover': { bgcolor: '#ea580c' },
              }}
            />
            {/* Top-Right Corner (ne) */}
            <Box
              onPointerDown={(e) => handleResizeStart(e, 'ne')}
              sx={{
                position: 'absolute',
                top: 0,
                right: 0,
                width: 14,
                height: 14,
                cursor: 'nesw-resize',
                zIndex: 51,
                borderRadius: '0 4px 0 0',
                '&:hover': { bgcolor: '#ea580c' },
              }}
            />
            {/* Bottom-Left Corner (sw) */}
            <Box
              onPointerDown={(e) => handleResizeStart(e, 'sw')}
              sx={{
                position: 'absolute',
                bottom: 0,
                left: 0,
                width: 14,
                height: 14,
                cursor: 'nesw-resize',
                zIndex: 51,
                borderRadius: '0 0 0 4px',
                '&:hover': { bgcolor: '#ea580c' },
              }}
            />
            {/* Bottom-Right Corner (se) */}
            <Box
              onPointerDown={(e) => handleResizeStart(e, 'se')}
              sx={{
                position: 'absolute',
                bottom: 0,
                right: 0,
                width: 14,
                height: 14,
                cursor: 'nwse-resize',
                zIndex: 51,
                borderRadius: '0 0 4px 0',
                '&:hover': { bgcolor: '#ea580c' },
              }}
            />
          </>
        )}

        {/* ===================== DRAWER HEADER (DRAG HANDLE) ===================== */}
        <Box
          onPointerDown={handleDragPointerDown}
          onDoubleClick={handleResetLayout}
          sx={{
            p: { xs: 2, sm: 2.25 },
            bgcolor: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            position: 'sticky',
            top: 0,
            zIndex: 10,
            cursor: isMobile ? 'default' : isDragging ? 'grabbing' : 'grab',
            userSelect: isDragging ? 'none' : 'auto',
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1.5 }}>
            {/* Left: Drag Handle Indicator + Hospital Name & Badges */}
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, flex: 1, minWidth: 0 }}>
              {!isMobile && (
                <Tooltip title="Drag header to move panel anywhere in viewport (Double-click to reset position)">
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      pt: 0.25,
                      color: isDragging ? '#ea580c' : '#94a3b8',
                      cursor: isDragging ? 'grabbing' : 'grab',
                      '&:hover': { color: '#ea580c' },
                    }}
                  >
                    <DragIndicator sx={{ fontSize: 20 }} />
                  </Box>
                </Tooltip>
              )}
              <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', mb: 0.5 }}>
                <Typography
                  variant="h6"
                  fontWeight={800}
                  sx={{
                    color: '#0f172a',
                    fontSize: { xs: 18, sm: 20 },
                    lineHeight: 1.25,
                    wordBreak: 'break-word',
                  }}
                >
                  {currentLead?.organizationName || 'Hospital Details'}
                </Typography>
                {currentLead?.leadNumber && (
                  <Chip
                    label={`#${currentLead.leadNumber}`}
                    size="small"
                    sx={{
                      bgcolor: 'rgba(234, 88, 12, 0.1)',
                      color: 'primary.main',
                      fontWeight: 800,
                      fontSize: 11,
                      height: 22,
                      border: '1px solid rgba(234, 88, 12, 0.25)',
                    }}
                  />
                )}
                {/* Closure Status */}
                {currentLead?.closureStatus && (
                  <Chip
                    label={currentLead.closureStatus}
                    size="small"
                    color={
                      currentLead.closureStatus === 'WON'
                        ? 'success'
                        : currentLead.closureStatus === 'LOST'
                        ? 'error'
                        : 'primary'
                    }
                    variant={currentLead.closureStatus === 'OPEN' ? 'outlined' : 'filled'}
                    sx={{ fontWeight: 700, fontSize: 11, height: 22 }}
                  />
                )}
                {/* Temperature / Score */}
                {(() => {
                  const rawTemp = currentLead?.leadTemperature;
                  if (!rawTemp) {
                    return (
                      <Chip
                        label="Unclassified"
                        size="small"
                        clickable
                        onClick={() => setLeadActionOpen(true)}
                        title="Click to classify lead temperature"
                        sx={{
                          fontWeight: 600,
                          fontSize: 11,
                          height: 22,
                          bgcolor: '#f1f5f9',
                          color: '#64748b',
                          border: '1px dashed #cbd5e1',
                          cursor: 'pointer',
                          borderRadius: 1.5,
                          '&:hover': {
                            bgcolor: 'rgba(234, 88, 12, 0.08)',
                            borderColor: '#ea580c',
                            color: '#ea580c',
                          },
                        }}
                      />
                    );
                  }
                  const tempVal = rawTemp.toUpperCase();
                  const isHot = tempVal === 'HOT';
                  const isWarm = tempVal === 'WARM';
                  const isCold = tempVal === 'COLD';
                  const label = isHot ? '🔥 Hot' : isWarm ? '🟠 Warm' : isCold ? '❄️ Cold' : rawTemp;
                  return (
                    <Chip
                      label={label}
                      size="small"
                      clickable
                      onClick={() => setLeadActionOpen(true)}
                      title="Click to update classification"
                      sx={{
                        fontWeight: 700,
                        fontSize: 11,
                        height: 22,
                        cursor: 'pointer',
                        bgcolor: isHot ? 'rgba(239, 68, 68, 0.12)' : isWarm ? 'rgba(234, 88, 12, 0.12)' : 'rgba(2, 132, 199, 0.12)',
                        color: isHot ? '#b91c1c' : isWarm ? '#c2410c' : '#0369a1',
                        border: '1px solid',
                        borderColor: isHot ? 'rgba(239, 68, 68, 0.3)' : isWarm ? 'rgba(234, 88, 12, 0.3)' : 'rgba(2, 132, 199, 0.3)',
                      }}
                    />
                  );
                })()}
              </Box>

              {/* Sub-header metadata */}
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', color: '#64748b', fontSize: 12 }}>
                {contactName && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Person sx={{ fontSize: 14 }} />
                    <Typography variant="caption" sx={{ color: '#334155', fontWeight: 600 }}>
                      {contactName} {contactDesignation ? `(${contactDesignation})` : ''}
                    </Typography>
                  </Box>
                )}
                {contactPhone && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Phone sx={{ fontSize: 13, color: 'primary.main' }} />
                    <Typography variant="caption" sx={{ color: '#0f172a', fontWeight: 600 }}>
                      {contactPhone}
                    </Typography>
                    <Tooltip title={copiedPhone ? 'Copied!' : 'Copy phone'}>
                      <IconButton size="small" onClick={handleCopyPhone} sx={{ p: 0.25 }}>
                        {copiedPhone ? (
                          <CheckIcon sx={{ fontSize: 12, color: '#10b981' }} />
                        ) : (
                          <ContentCopy sx={{ fontSize: 12 }} />
                        )}
                      </IconButton>
                    </Tooltip>
                  </Box>
                )}
                {currentLead?.address && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <LocationOn sx={{ fontSize: 14, color: '#ef4444' }} />
                    <Typography
                      variant="caption"
                      sx={{
                        color: '#64748b',
                        maxWidth: { xs: 200, sm: 350 },
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {currentLead.address}
                    </Typography>
                  </Box>
                )}
              </Box>
            </Box>
          </Box>

            {/* Right: Quick Action Controls */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {contactPhone && (
                <Tooltip title="Call Primary Contact">
                  <IconButton
                    component="a"
                    href={`tel:${contactPhone}`}
                    size="small"
                    sx={{
                      bgcolor: 'rgba(2, 132, 199, 0.1)',
                      color: '#0284c7',
                      '&:hover': { bgcolor: 'rgba(2, 132, 199, 0.2)' },
                    }}
                  >
                    <PhoneInTalk sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              )}
              {contactPhone && (
                <Tooltip title="WhatsApp Message">
                  <IconButton
                    size="small"
                    onClick={() => handleOpenWhatsAppDialog('contact')}
                    sx={{
                      bgcolor: 'rgba(37, 211, 102, 0.12)',
                      color: '#15803d',
                      '&:hover': { bgcolor: 'rgba(37, 211, 102, 0.22)' },
                    }}
                  >
                    <WhatsAppIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title="Refresh Details">
                <IconButton
                  size="small"
                  onClick={() => fetchLeadDetails(false)}
                  disabled={refreshing}
                  sx={{ color: '#64748b' }}
                >
                  <Refresh sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
              <Tooltip title="Open in Full Standalone Page">
                <IconButton
                  size="small"
                  onClick={handleNavigateFullPage}
                  sx={{
                    border: '1px solid #e2e8f0',
                    borderRadius: 1.5,
                    color: '#64748b',
                    '&:hover': { bgcolor: '#f1f5f9', color: 'primary.main' },
                  }}
                >
                  <OpenInNew sx={{ fontSize: 18 }} />
                </IconButton>
              </Tooltip>
              {!isMobile && (
                <Tooltip title={layout.isCustomized ? 'Reset Position & Size (Dock to Right)' : 'Default Right Docked'}>
                  <span>
                    <IconButton
                      size="small"
                      onClick={handleResetLayout}
                      disabled={!layout.isCustomized}
                      sx={{
                        border: '1px solid',
                        borderColor: layout.isCustomized ? 'rgba(234, 88, 12, 0.35)' : '#e2e8f0',
                        borderRadius: 1.5,
                        color: layout.isCustomized ? '#ea580c' : '#94a3b8',
                        bgcolor: layout.isCustomized ? 'rgba(234, 88, 12, 0.08)' : 'transparent',
                        '&:hover': {
                          bgcolor: 'rgba(234, 88, 12, 0.15)',
                          color: '#ea580c',
                          borderColor: '#ea580c',
                        },
                      }}
                    >
                      <RestartAlt sx={{ fontSize: 18 }} />
                    </IconButton>
                  </span>
                </Tooltip>
              )}
              <IconButton size="small" onClick={onClose} sx={{ color: '#64748b' }}>
                <Close sx={{ fontSize: 20 }} />
              </IconButton>
            </Box>
          </Box>

          {/* Navigation Tabs */}
          <Tabs
            value={currentTab}
            onChange={(e, val) => setCurrentTab(val)}
            variant="scrollable"
            scrollButtons="auto"
            sx={{
              mt: 1.5,
              minHeight: 40,
              borderBottom: '1px solid #f1f5f9',
              '& .MuiTab-root': {
                minHeight: 40,
                py: 0.75,
                px: 2,
                fontSize: 13,
                fontWeight: 600,
                textTransform: 'none',
                color: '#64748b',
                '&.Mui-selected': {
                  color: 'primary.main',
                  fontWeight: 700,
                },
              },
            }}
          >
            <Tab label="Overview & Profile" />
            <Tab label={`Calls & Follow-ups (${combinedCallHistory.length})`} />
            <Tab label={`Demos & Walk-ins (${demos.length + walkIns.length})`} />
            <Tab label={`Timeline & Notes (${activities.length})`} />
          </Tabs>
        </Box>

        {/* ===================== DRAWER BODY ===================== */}
        <Box sx={{ flex: 1, overflowY: 'auto', p: { xs: 2, sm: 2.5 }, bgcolor: '#f8fafc' }}>
          {loading && !currentLead ? (
            <Stack spacing={2} sx={{ py: 3 }}>
              <Skeleton variant="rounded" height={120} sx={{ borderRadius: 2.5 }} />
              <Skeleton variant="rounded" height={180} sx={{ borderRadius: 2.5 }} />
              <Skeleton variant="rounded" height={140} sx={{ borderRadius: 2.5 }} />
            </Stack>
          ) : error && !currentLead ? (
            <Alert severity="error" sx={{ my: 3, borderRadius: 2 }} action={<Button color="inherit" size="small" onClick={() => fetchLeadDetails(true)}>Retry</Button>}>
              {error}
            </Alert>
          ) : (
            <>
              {/* ==================== TAB 0: OVERVIEW ==================== */}
              {currentTab === 0 && (
                <Stack spacing={2.5}>
                  {/* Next Action Banner */}
                  {(currentLead?.nextFollowUpAt || currentLead?.latestDemo?.demoDate || currentLead?.latestWalkIn?.walkInDate) && (
                    <Paper
                      elevation={0}
                      sx={{
                        p: 2,
                        borderRadius: 2.5,
                        bgcolor: '#ffffff',
                        border: '1px solid #e0f2fe',
                        borderLeft: '4px solid #0284c7',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.5,
                      }}
                    >
                      <Box>
                        <Typography variant="caption" sx={{ color: '#0284c7', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                          Next Scheduled Action
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.25 }}>
                          <Schedule sx={{ fontSize: 18, color: '#0284c7' }} />
                          <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                            {currentLead?.nextFollowUpAt
                              ? `Follow-up: ${formatDateTime(currentLead.nextFollowUpAt)}`
                              : currentLead?.latestDemo?.demoDate
                              ? `Demo: ${formatDate(currentLead.latestDemo.demoDate)} ${currentLead.latestDemo.demoTime || ''}`
                              : `Walk-in: ${formatDate(currentLead.latestWalkIn.walkInDate)} ${currentLead.latestWalkIn.walkInTime || ''}`}
                          </Typography>
                        </Box>
                        {currentLead?.latestRemark && (
                          <Typography variant="caption" sx={{ color: '#475569', fontStyle: 'italic', display: 'block', mt: 0.25 }}>
                            "{currentLead.latestRemark}"
                          </Typography>
                        )}
                      </Box>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Button
                          variant="contained"
                          size="small"
                          onClick={handleOpenCallDialog}
                          startIcon={<PhoneInTalk sx={{ fontSize: 15 }} />}
                          sx={{ textTransform: 'none', fontWeight: 600, fontSize: 12, borderRadius: 2 }}
                        >
                          Log Call
                        </Button>
                        <Button
                          variant="outlined"
                          size="small"
                          onClick={handleOpenRescheduleDialog}
                          sx={{ textTransform: 'none', fontWeight: 600, fontSize: 12, borderRadius: 2 }}
                        >
                          Reschedule
                        </Button>
                        {currentLead?.nextFollowUpAt && (
                          <Button
                            variant="outlined"
                            color="success"
                            size="small"
                            onClick={handleCompleteFollowUp}
                            sx={{ textTransform: 'none', fontWeight: 600, fontSize: 12, borderRadius: 2 }}
                          >
                            Mark Done
                          </Button>
                        )}
                      </Box>
                    </Paper>
                  )}

                  {/* Grid of details */}
                  <Grid container spacing={2}>
                    {/* ================= UPPER SECTION ================= */}
                    {/* 1. Upper Left: Call History / Calling Pipeline */}
                    <Grid item xs={12} md={6} lg={7}>
                      <Paper
                        elevation={0}
                        sx={{
                          p: 2,
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          borderRadius: 2.5,
                          border: '1px solid #e2e8f0',
                          bgcolor: '#ffffff',
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                              <PhoneInTalk sx={{ fontSize: 18, color: 'primary.main' }} />
                              Call History / Calling Pipeline
                            </Typography>
                            <Chip
                              label={`${combinedCallHistory.length} ${combinedCallHistory.length === 1 ? 'Call' : 'Calls'}`}
                              size="small"
                              sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(234, 88, 12, 0.1)', color: 'primary.main' }}
                            />
                          </Box>
                          <Button
                            size="small"
                            variant="contained"
                            onClick={handleOpenCallDialog}
                            startIcon={<PhoneInTalk sx={{ fontSize: 14 }} />}
                            sx={{ textTransform: 'none', fontSize: 11, fontWeight: 600, py: 0.3, px: 1.25, borderRadius: 1.75 }}
                          >
                            Log Call
                          </Button>
                        </Box>

                        {combinedCallHistory.length === 0 ? (
                          <Box sx={{ p: 3, my: 'auto', textAlign: 'center', bgcolor: '#f8fafc', borderRadius: 2, border: '1px dashed #cbd5e1' }}>
                            <PhoneInTalk sx={{ fontSize: 36, color: '#94a3b8', mb: 1 }} />
                            <Typography variant="body2" fontWeight={600} sx={{ color: '#0f172a' }}>
                              No Call History Yet
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mb: 1.5 }}>
                              No calls have been logged for this hospital lead.
                            </Typography>
                            <Button
                              size="small"
                              variant="outlined"
                              startIcon={<PhoneInTalk sx={{ fontSize: 14 }} />}
                              onClick={handleOpenCallDialog}
                              sx={{ textTransform: 'none', borderRadius: 2, fontWeight: 600, fontSize: 11 }}
                            >
                              Log First Call
                            </Button>
                          </Box>
                        ) : (
                          <Box sx={{ flex: 1, maxHeight: 520, overflowY: 'auto', pr: 0.5 }}>
                            <Stack spacing={1.5}>
                              {combinedCallHistory.map((call, index) => {
                                const callNumber = combinedCallHistory.length - index;
                                const style = getDispositionStyle(call.disposition);
                                const contactObj =
                                  call.calledContact && typeof call.calledContact === 'object'
                                    ? call.calledContact
                                    : (contacts.find((c) => c._id === (call.calledContact?._id || call.calledContact)) || null);
                                const contactPersonName =
                                  contactObj?.name ||
                                  call.calledContactName ||
                                  currentLead?.primaryContact?.name ||
                                  currentLead?.contactName ||
                                  'Primary Contact';
                                const contactPersonPhone =
                                  contactObj?.phone ||
                                  call.calledContactPhone ||
                                  currentLead?.primaryContact?.phone ||
                                  currentLead?.phone ||
                                  '';
                                const contactPersonDesig =
                                  contactObj?.designation ||
                                  currentLead?.primaryContact?.designation ||
                                  '';
                                const callerAgentName =
                                  call.user?.fullName ||
                                  call.user?.username ||
                                  call.performedByName ||
                                  'Agent';
                                const isExpanded = Boolean(expandedRemarks[call._id || index]);
                                const remarksText = call.remark || call.details || '';
                                const isLongRemark = remarksText.length > 120;

                                const hasFollowUp = Boolean(call.followUpAt);
                                const followUpOverdue = hasFollowUp && isOverdue(call.followUpAt, currentLead?.closureStatus);
                                const followUpUpcoming = hasFollowUp && isUpcoming(call.followUpAt, currentLead?.closureStatus);

                                return (
                                  <Paper
                                    key={call._id || index}
                                    elevation={0}
                                    sx={{
                                      p: 1.75,
                                      borderRadius: 2,
                                      border: '1px solid #e2e8f0',
                                      borderLeft: `4px solid ${style.color || '#0284c7'}`,
                                      bgcolor: '#ffffff',
                                      transition: 'all 0.2s ease',
                                      '&:hover': {
                                        boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                                        borderColor: '#cbd5e1',
                                      },
                                    }}
                                  >
                                    {/* Call Header */}
                                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                                      <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                                        Call #{callNumber} — {formatDate(call.calledAt)}, {formatTime(call.calledAt)}
                                      </Typography>
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                        <Chip
                                          label={call.disposition || 'Call'}
                                          size="small"
                                          sx={{
                                            bgcolor: style.bg,
                                            color: style.color,
                                            border: `1px solid ${style.border}`,
                                            fontWeight: 700,
                                            fontSize: 10.5,
                                            height: 22,
                                          }}
                                        />
                                        {call.leadTemperature && (
                                          <Chip
                                            label={call.leadTemperature}
                                            size="small"
                                            sx={{
                                              height: 20,
                                              fontSize: 10,
                                              fontWeight: 700,
                                              bgcolor:
                                                call.leadTemperature === 'Hot'
                                                  ? 'rgba(239, 68, 68, 0.1)'
                                                  : call.leadTemperature === 'Warm'
                                                  ? 'rgba(245, 158, 11, 0.1)'
                                                  : 'rgba(2, 132, 199, 0.1)',
                                              color:
                                                call.leadTemperature === 'Hot'
                                                  ? '#dc2626'
                                                  : call.leadTemperature === 'Warm'
                                                  ? '#d97706'
                                                  : '#0284c7',
                                              border:
                                                call.leadTemperature === 'Hot'
                                                  ? '1px solid #fecaca'
                                                  : call.leadTemperature === 'Warm'
                                                  ? '1px solid #fde68a'
                                                  : '1px solid #bae6fd',
                                            }}
                                          />
                                        )}
                                      </Box>
                                    </Box>

                                    {/* Call Details: Called Person, Phone, Caller Agent */}
                                    <Box
                                      sx={{
                                        display: 'grid',
                                        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                                        gap: 0.75,
                                        mb: 1,
                                        bgcolor: '#f8fafc',
                                        p: 1.25,
                                        borderRadius: 1.5,
                                        border: '1px solid #f1f5f9',
                                      }}
                                    >
                                      <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: 10.5 }}>
                                          Called Person
                                        </Typography>
                                        <Typography variant="caption" fontWeight={700} sx={{ color: '#0f172a' }}>
                                          {contactPersonName} {contactPersonDesig ? `(${contactPersonDesig})` : ''}
                                        </Typography>
                                      </Box>

                                      <Box>
                                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', fontSize: 10.5 }}>
                                          Contact Phone
                                        </Typography>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                          <Typography variant="caption" fontWeight={600} sx={{ color: '#0f172a' }}>
                                            {contactPersonPhone || '—'}
                                          </Typography>
                                          {contactPersonPhone && (
                                            <Tooltip title="Call">
                                              <IconButton
                                                component="a"
                                                href={`tel:${contactPersonPhone}`}
                                                size="small"
                                                sx={{ p: 0.2, color: '#0284c7' }}
                                              >
                                                <PhoneInTalk sx={{ fontSize: 12 }} />
                                              </IconButton>
                                            </Tooltip>
                                          )}
                                        </Box>
                                      </Box>

                                      <Box sx={{ gridColumn: { xs: '1', sm: 'span 2' } }}>
                                        <Typography variant="caption" sx={{ color: '#64748b', fontSize: 10.5 }}>
                                          Called By: <strong>{callerAgentName}</strong>
                                        </Typography>
                                      </Box>
                                    </Box>

                                    {/* Remarks / Conversation Notes */}
                                    <Box sx={{ bgcolor: '#ffffff', p: 1.25, borderRadius: 1.5, border: '1px dashed #cbd5e1', mb: hasFollowUp ? 1 : 0 }}>
                                      <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600, display: 'block', mb: 0.25 }}>
                                        Remarks / Notes:
                                      </Typography>
                                      <Typography variant="caption" sx={{ color: '#334155', display: 'block', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                                        {remarksText
                                          ? isLongRemark && !isExpanded
                                            ? `${remarksText.slice(0, 120)}...`
                                          : remarksText
                                          : 'No conversation remarks recorded.'}
                                      </Typography>
                                      {isLongRemark && (
                                        <Button
                                          size="small"
                                          onClick={() => toggleExpandRemark(call._id || index)}
                                          endIcon={isExpanded ? <ExpandLess sx={{ fontSize: 14 }} /> : <ExpandMore sx={{ fontSize: 14 }} />}
                                          sx={{ textTransform: 'none', fontSize: 10.5, p: 0, minWidth: 0, mt: 0.25, fontWeight: 600 }}
                                        >
                                          {isExpanded ? 'Show less' : 'Read full remarks'}
                                        </Button>
                                      )}
                                    </Box>

                                    {/* Next Follow-up Section if scheduled */}
                                    {hasFollowUp && (
                                      <Box
                                        sx={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'space-between',
                                          flexWrap: 'wrap',
                                          gap: 1,
                                          p: 1,
                                          borderRadius: 1.5,
                                          bgcolor: followUpOverdue ? 'rgba(239, 68, 68, 0.05)' : 'rgba(2, 132, 199, 0.05)',
                                          border: `1px solid ${followUpOverdue ? '#fecaca' : '#bae6fd'}`,
                                        }}
                                      >
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                          <Schedule sx={{ fontSize: 14, color: followUpOverdue ? '#dc2626' : '#0284c7' }} />
                                          <Typography variant="caption" sx={{ color: followUpOverdue ? '#dc2626' : '#0284c7', fontWeight: 600 }}>
                                            Next Follow-up: <strong>{formatDate(call.followUpAt)}, {formatTime(call.followUpAt)}</strong>
                                          </Typography>
                                        </Box>
                                        <Chip
                                          label={
                                            followUpOverdue
                                              ? 'Overdue Follow-up'
                                              : followUpUpcoming
                                              ? 'Scheduled Follow-up'
                                              : 'Past Follow-up'
                                          }
                                          size="small"
                                          sx={{
                                            height: 18,
                                            fontSize: 9.5,
                                            fontWeight: 700,
                                            bgcolor: followUpOverdue ? '#dc2626' : followUpUpcoming ? '#0284c7' : '#64748b',
                                            color: '#ffffff',
                                          }}
                                        />
                                      </Box>
                                    )}
                                  </Paper>
                                );
                              })}
                            </Stack>
                          </Box>
                        )}
                      </Paper>
                    </Grid>

                    {/* 2. Upper Right: Contact Information */}
                    <Grid item xs={12} md={6} lg={5}>
                      <Paper
                        elevation={0}
                        sx={{
                          p: 2,
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          borderRadius: 2.5,
                          border: '1px solid #e2e8f0',
                          bgcolor: '#ffffff',
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                              <Person sx={{ fontSize: 18, color: 'primary.main' }} />
                              Contact Person(s)
                            </Typography>
                            <Chip
                              label={contacts.length || (primaryContact ? 1 : 0)}
                              size="small"
                              sx={{ height: 20, fontSize: 10, fontWeight: 700, bgcolor: 'rgba(2, 132, 199, 0.1)', color: '#0284c7' }}
                            />
                          </Box>
                          <Button
                            size="small"
                            onClick={handleOpenContactDialog}
                            startIcon={<PersonAdd sx={{ fontSize: 14 }} />}
                            sx={{ textTransform: 'none', fontSize: 11, fontWeight: 600, py: 0.2 }}
                          >
                            Add Contact
                          </Button>
                        </Box>

                        <Box sx={{ flex: 1, maxHeight: 520, overflowY: 'auto', pr: 0.5 }}>
                          <Stack spacing={1.25}>
                            {/* Primary Contact Card */}
                            <Box sx={{ bgcolor: '#f8fafc', p: 1.5, borderRadius: 2, border: '1px solid #e2e8f0' }}>
                              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                                  {contactName}
                                </Typography>
                                <Chip label="Primary Contact" size="small" color="primary" sx={{ height: 18, fontSize: 10, fontWeight: 700 }} />
                              </Box>
                              {contactDesignation && (
                                <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.25 }}>
                                  {contactDesignation}
                                </Typography>
                              )}
                              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 1 }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                  <Typography variant="body2" sx={{ color: '#0f172a', fontWeight: 600 }}>
                                    {contactPhone || 'No phone number'}
                                  </Typography>
                                  {contactPhone && (
                                    <Tooltip title={copiedPhone ? 'Copied!' : 'Copy phone'}>
                                      <IconButton size="small" onClick={handleCopyPhone} sx={{ p: 0.25 }}>
                                        {copiedPhone ? <CheckIcon sx={{ fontSize: 12, color: '#10b981' }} /> : <ContentCopy sx={{ fontSize: 12 }} />}
                                      </IconButton>
                                    </Tooltip>
                                  )}
                                </Box>
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                  {contactPhone && (
                                    <>
                                      <Tooltip title="Call">
                                        <IconButton
                                          component="a"
                                          href={`tel:${contactPhone}`}
                                          size="small"
                                          sx={{ p: 0.5, bgcolor: 'rgba(2, 132, 199, 0.1)', color: '#0284c7' }}
                                        >
                                          <PhoneInTalk sx={{ fontSize: 14 }} />
                                        </IconButton>
                                      </Tooltip>
                                      <Tooltip title="Send WhatsApp">
                                        <IconButton
                                          size="small"
                                          onClick={() => handleOpenWhatsAppDialog('contact')}
                                          sx={{ p: 0.5, bgcolor: 'rgba(37, 211, 102, 0.1)', color: '#16a34a' }}
                                        >
                                          <WhatsAppIcon sx={{ fontSize: 14 }} />
                                        </IconButton>
                                      </Tooltip>
                                    </>
                                  )}
                                  <Tooltip title="Edit Primary Contact">
                                    <IconButton
                                      size="small"
                                      onClick={() => handleOpenEditContactDialog(primaryContact || { name: contactName, phone: contactPhone, isPrimary: true })}
                                      sx={{ p: 0.5, bgcolor: 'rgba(234, 88, 12, 0.1)', color: '#ea580c' }}
                                    >
                                      <Edit sx={{ fontSize: 14 }} />
                                    </IconButton>
                                  </Tooltip>
                                </Box>
                              </Box>
                              {primaryContact?.email && (
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.75 }}>
                                  <Email sx={{ fontSize: 13, color: '#64748b' }} />
                                  <Typography
                                    component="a"
                                    href={`mailto:${primaryContact.email}`}
                                    variant="caption"
                                    sx={{ color: 'primary.main', textDecoration: 'none' }}
                                  >
                                    {primaryContact.email}
                                  </Typography>
                                </Box>
                              )}
                              {primaryContact?.altPhone && (
                                <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5 }}>
                                  Alt Phone: <strong>{primaryContact.altPhone}</strong>
                                </Typography>
                              )}
                            </Box>

                            {/* Secondary Contacts */}
                            {contacts
                              .filter((c) => !c.isPrimary && c._id !== primaryContact?._id)
                              .map((c) => (
                                <Box key={c._id} sx={{ p: 1.25, borderRadius: 1.75, border: '1px solid #f1f5f9', bgcolor: '#ffffff', '&:hover': { bgcolor: '#f8fafc' } }}>
                                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <Typography variant="caption" fontWeight={700} sx={{ color: '#0f172a' }}>
                                      {c.name} {c.designation ? `(${c.designation})` : ''}
                                    </Typography>
                                    <Chip label="Contact" size="small" sx={{ height: 16, fontSize: 9, fontWeight: 600 }} />
                                  </Box>
                                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.5 }}>
                                    <Typography variant="caption" sx={{ color: '#334155', fontWeight: 600 }}>
                                      📞 {c.phone}
                                    </Typography>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                      {c.phone && (
                                        <Tooltip title="Call">
                                          <IconButton component="a" href={`tel:${c.phone}`} size="small" sx={{ p: 0.2, color: '#0284c7' }}>
                                            <PhoneInTalk sx={{ fontSize: 12 }} />
                                          </IconButton>
                                        </Tooltip>
                                      )}
                                      <Tooltip title="Edit Contact">
                                        <IconButton
                                          size="small"
                                          onClick={() => handleOpenEditContactDialog(c)}
                                          sx={{ p: 0.2, color: '#ea580c' }}
                                        >
                                          <Edit sx={{ fontSize: 12 }} />
                                        </IconButton>
                                      </Tooltip>
                                    </Box>
                                  </Box>
                                  {c.email && (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.25 }}>
                                      <Email sx={{ fontSize: 11, color: '#64748b' }} />
                                      <Typography component="a" href={`mailto:${c.email}`} variant="caption" sx={{ color: 'primary.main', textDecoration: 'none', fontSize: 11 }}>
                                        {c.email}
                                      </Typography>
                                    </Box>
                                  )}
                                </Box>
                              ))}
                          </Stack>
                        </Box>
                      </Paper>
                    </Grid>

                    {/* ================= LOWER SECTION ================= */}
                    {/* 3. Hospital & Location Card */}
                    <Grid item xs={12} md={6}>
                      <Paper
                        elevation={0}
                        sx={{
                          p: 2,
                          height: '100%',
                          borderRadius: 2.5,
                          border: '1px solid #e2e8f0',
                          bgcolor: '#ffffff',
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                          <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                            <LocationOn sx={{ fontSize: 18, color: '#ef4444' }} />
                            Location & Organization
                          </Typography>
                          <Button
                            size="small"
                            onClick={handleOpenEditDialog}
                            startIcon={<Edit sx={{ fontSize: 13 }} />}
                            sx={{ textTransform: 'none', fontSize: 11, fontWeight: 600, py: 0.2 }}
                          >
                            Edit Info
                          </Button>
                        </Box>

                        <Stack spacing={1.25}>
                          <Box>
                            <Typography variant="caption" sx={{ color: '#64748b' }}>Complete Address</Typography>
                            <Typography variant="body2" sx={{ color: '#0f172a', fontWeight: 600 }}>
                              {currentLead?.address || 'Address not recorded'}
                            </Typography>
                          </Box>

                          <Box sx={{ display: 'flex', gap: 2 }}>
                            <Box sx={{ flex: 1 }}>
                              <Typography variant="caption" sx={{ color: '#64748b' }}>Type</Typography>
                              <Typography variant="body2" sx={{ color: '#0f172a', fontWeight: 600 }}>
                                {currentLead?.organizationType || 'Hospital'}
                              </Typography>
                            </Box>
                            <Box sx={{ flex: 1 }}>
                              <Typography variant="caption" sx={{ color: '#64748b' }}>Industry</Typography>
                              <Typography variant="body2" sx={{ color: '#0f172a', fontWeight: 600 }}>
                                {currentLead?.industry || 'Healthcare'}
                              </Typography>
                            </Box>
                          </Box>

                          {/* Coordinates / Map Link */}
                          <Box sx={{ pt: 0.5 }}>
                            {mapsLink ? (
                              <Button
                                component="a"
                                href={mapsLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                variant="outlined"
                                size="small"
                                startIcon={<Launch sx={{ fontSize: 14 }} />}
                                sx={{ textTransform: 'none', fontSize: 11, borderRadius: 2 }}
                              >
                                View on Google Maps
                              </Button>
                            ) : (
                              <Typography variant="caption" sx={{ color: '#94a3b8', fontStyle: 'italic' }}>
                                Maps link not available (no coordinates or address recorded)
                              </Typography>
                            )}
                          </Box>

                          {/* Verification status if available */}
                          {currentLead?.createdLocation?.geofenceStatus && (
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pt: 0.5 }}>
                              <GpsFixed sx={{ fontSize: 14, color: '#10b981' }} />
                              <Typography variant="caption" sx={{ color: '#475569' }}>
                                Geofence: <strong>{currentLead.createdLocation.geofenceStatus}</strong>
                                {currentLead.createdLocation.distanceMetres != null && ` (${currentLead.createdLocation.distanceMetres}m)`}
                              </Typography>
                            </Box>
                          )}
                        </Stack>
                      </Paper>
                    </Grid>

                    {/* 4. CRM Assignment & Ownership Card */}
                    <Grid item xs={12} md={6}>
                      <Paper
                        elevation={0}
                        sx={{
                          p: 2,
                          height: '100%',
                          borderRadius: 2.5,
                          border: '1px solid #e2e8f0',
                          bgcolor: '#ffffff',
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                          <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                            <AssignmentInd sx={{ fontSize: 18, color: '#8b5cf6' }} />
                            Assignment & Ownership
                          </Typography>
                          <Button
                            size="small"
                            onClick={handleOpenTransferDialog}
                            startIcon={<SwapHoriz sx={{ fontSize: 14 }} />}
                            sx={{ textTransform: 'none', fontSize: 11, fontWeight: 600, py: 0.2 }}
                          >
                            Transfer
                          </Button>
                        </Box>

                        <Stack spacing={1.25}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                            <Typography variant="caption" sx={{ color: '#64748b' }}>Assigned Calling Agent</Typography>
                            <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                              {currentLead?.currentOwnerName || currentLead?.currentOwner?.fullName || currentLead?.currentOwner?.username || 'Unassigned'}
                            </Typography>
                          </Box>

                          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                            <Typography variant="caption" sx={{ color: '#64748b' }}>Assigned Sales Agent</Typography>
                            <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                              {currentLead?.latestDemo?.salesAgentName ||
                                currentLead?.latestWalkIn?.salesAgentName ||
                                currentLead?.latestSalesFollowUp?.salesAgentName ||
                                'Not Assigned'}
                            </Typography>
                          </Box>

                          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                            <Typography variant="caption" sx={{ color: '#64748b' }}>Lead Source</Typography>
                            <Chip label={currentLead?.leadSource || 'Manual'} size="small" sx={{ height: 20, fontSize: 10, fontWeight: 600 }} />
                          </Box>

                          {currentLead?.sourceRemarks && (
                            <Box>
                              <Typography variant="caption" sx={{ color: '#64748b' }}>Source Remarks</Typography>
                              <Typography variant="caption" sx={{ display: 'block', color: '#334155', fontStyle: 'italic' }}>
                                "${currentLead.sourceRemarks}"
                              </Typography>
                            </Box>
                          )}

                          <Divider sx={{ my: 0.5 }} />

                          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                            <Typography variant="caption" sx={{ color: '#64748b' }}>Created By</Typography>
                            <Typography variant="caption" sx={{ color: '#334155', fontWeight: 600 }}>
                              {currentLead?.createdByName || currentLead?.createdBy?.fullName || 'System'} • {formatDate(currentLead?.createdAt)}
                            </Typography>
                          </Box>

                          {currentLead?.updatedAt && (
                            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                              <Typography variant="caption" sx={{ color: '#64748b' }}>Last Updated</Typography>
                              <Typography variant="caption" sx={{ color: '#334155' }}>
                                {formatDateTime(currentLead.updatedAt)}
                              </Typography>
                            </Box>
                          )}
                        </Stack>
                      </Paper>
                    </Grid>

                    {/* 5. Commercial, Software & Outcome Card */}
                    <Grid item xs={12}>
                      <Paper
                        elevation={0}
                        sx={{
                          p: 2,
                          borderRadius: 2.5,
                          border: '1px solid #e2e8f0',
                          bgcolor: '#ffffff',
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                          <Typography variant="subtitle2" fontWeight={700} sx={{ color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                            <EmojiEvents sx={{ fontSize: 18, color: '#f59e0b' }} />
                            Commercial & Status
                          </Typography>
                          {currentLead?.closureStatus === 'OPEN' ? (
                            <Box sx={{ display: 'flex', gap: 0.5 }}>
                              <Button
                                size="small"
                                color="success"
                                onClick={() => handleOpenCloseDialog('won')}
                                sx={{ textTransform: 'none', fontSize: 11, fontWeight: 700, py: 0.2 }}
                              >
                                Won
                              </Button>
                              <Button
                                size="small"
                                color="error"
                                onClick={() => handleOpenCloseDialog('lost')}
                                sx={{ textTransform: 'none', fontSize: 11, fontWeight: 700, py: 0.2 }}
                              >
                                Lost
                              </Button>
                            </Box>
                          ) : (
                            <Button
                              size="small"
                              onClick={handleReopen}
                              sx={{ textTransform: 'none', fontSize: 11, fontWeight: 600, py: 0.2 }}
                            >
                              Reopen
                            </Button>
                          )}
                        </Box>

                        <Grid container spacing={2}>
                          <Grid item xs={12} sm={6}>
                            <Stack spacing={1.25}>
                              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                <Typography variant="caption" sx={{ color: '#64748b' }}>Lead Status</Typography>
                                <Chip
                                  label={currentLead?.closureStatus || 'OPEN'}
                                  size="small"
                                  color={
                                    currentLead?.closureStatus === 'WON'
                                      ? 'success'
                                      : currentLead?.closureStatus === 'LOST'
                                      ? 'error'
                                      : 'primary'
                                  }
                                  sx={{ height: 20, fontSize: 10, fontWeight: 700 }}
                                />
                              </Box>

                              {currentLead?.closureStatus === 'WON' && (
                                <>
                                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <Typography variant="caption" sx={{ color: '#64748b' }}>Deal Value</Typography>
                                    <Typography variant="body2" fontWeight={700} sx={{ color: '#059669' }}>
                                      ₹{Number(currentLead.dealValue || 0).toLocaleString('en-IN')}
                                    </Typography>
                                  </Box>
                                  {currentLead.product && (
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                      <Typography variant="caption" sx={{ color: '#64748b' }}>Product</Typography>
                                      <Typography variant="caption" fontWeight={600} sx={{ color: '#0f172a' }}>
                                        {currentLead.product}
                                      </Typography>
                                    </Box>
                                  )}
                                </>
                              )}

                              {currentLead?.closureStatus === 'LOST' && currentLead.lostReason && (
                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                  <Typography variant="caption" sx={{ color: '#64748b' }}>Lost Reason</Typography>
                                  <Typography variant="caption" fontWeight={700} sx={{ color: '#dc2626' }}>
                                    {currentLead.lostReason}
                                  </Typography>
                                </Box>
                              )}

                              {currentLead?.closingRemark && (
                                <Box>
                                  <Typography variant="caption" sx={{ color: '#64748b' }}>Closure Remark</Typography>
                                  <Typography variant="caption" sx={{ display: 'block', color: '#475569', fontStyle: 'italic' }}>
                                    "${currentLead.closingRemark}"
                                  </Typography>
                                </Box>
                              )}
                            </Stack>
                          </Grid>

                          <Grid item xs={12} sm={6}>
                            <Stack spacing={1.25}>
                              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                <Typography variant="caption" sx={{ color: '#64748b' }}>Software Currently Used</Typography>
                                <Typography variant="caption" fontWeight={600} sx={{ color: '#0f172a' }}>
                                  {currentLead?.existingSoftwareUsed || 'Unknown'} {currentLead?.softwareName ? `(${currentLead.softwareName})` : ''}
                                </Typography>
                              </Box>

                              {currentLead?.remarks && (
                                <Box>
                                  <Typography variant="caption" sx={{ color: '#64748b' }}>Initial Remarks</Typography>
                                  <Typography variant="caption" sx={{ display: 'block', color: '#334155' }}>
                                    {currentLead.remarks}
                                  </Typography>
                                </Box>
                              )}
                            </Stack>
                          </Grid>
                        </Grid>
                      </Paper>
                    </Grid>
                  </Grid>
                </Stack>
              )}

              {/* ==================== TAB 1: CALLS & FOLLOW-UPS ==================== */}
              {currentTab === 1 && (
                <Stack spacing={2.5}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Typography variant="subtitle1" fontWeight={700} sx={{ color: '#0f172a' }}>
                      Call Logs & Follow-up History
                    </Typography>
                    <Button
                      variant="contained"
                      size="small"
                      onClick={handleOpenCallDialog}
                      startIcon={<PhoneInTalk sx={{ fontSize: 15 }} />}
                      sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2 }}
                    >
                      Log New Call
                    </Button>
                  </Box>

                  {combinedCallHistory.length === 0 ? (
                    <Paper elevation={0} sx={{ p: 4, textAlign: 'center', borderRadius: 2.5, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                      <PhoneInTalk sx={{ fontSize: 40, color: '#94a3b8', mb: 1 }} />
                      <Typography variant="body1" fontWeight={600} sx={{ color: '#0f172a' }}>
                        No call logs recorded yet
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 2 }}>
                        Click below to record your first call log and discussion note.
                      </Typography>
                      <Button variant="outlined" size="small" onClick={handleOpenCallDialog} sx={{ textTransform: 'none', borderRadius: 2 }}>
                        Log First Call
                      </Button>
                    </Paper>
                  ) : (
                    <Stack spacing={1.5}>
                      {combinedCallHistory.map((log) => {
                        const style = getDispositionStyle(log.disposition);
                        return (
                          <Paper
                            key={log._id}
                            elevation={0}
                            sx={{
                              p: 2,
                              borderRadius: 2.5,
                              border: '1px solid #e2e8f0',
                              bgcolor: '#ffffff',
                            }}
                          >
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Chip
                                  label={log.disposition || 'Call'}
                                  size="small"
                                  sx={{
                                    bgcolor: style.bg,
                                    color: style.color,
                                    border: `1px solid ${style.border}`,
                                    fontWeight: 700,
                                    fontSize: 11,
                                    height: 22,
                                  }}
                                />
                                <Typography variant="caption" sx={{ color: '#64748b' }}>
                                  Called by <strong>{log.user?.fullName || log.user?.username || 'Agent'}</strong>
                                </Typography>
                              </Box>
                              <Typography variant="caption" sx={{ color: '#94a3b8' }}>
                                {formatDateTime(log.calledAt || log.createdAt)}
                              </Typography>
                            </Box>

                            {log.remark ? (
                              <Box sx={{ bgcolor: '#f8fafc', p: 1.25, borderRadius: 2, border: '1px dashed #cbd5e1', my: 1 }}>
                                <Typography variant="caption" sx={{ color: '#334155', fontStyle: 'italic', lineHeight: 1.4 }}>
                                  "{log.remark}"
                                </Typography>
                              </Box>
                            ) : (
                              <Typography variant="caption" sx={{ color: '#94a3b8', fontStyle: 'italic' }}>
                                No discussion remark entered
                              </Typography>
                            )}

                            {log.nextFollowUpAt && (
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, mt: 1 }}>
                                <Schedule sx={{ fontSize: 14, color: '#0284c7' }} />
                                <Typography variant="caption" sx={{ color: '#0284c7', fontWeight: 600 }}>
                                  Next follow-up set for: {formatDateTime(log.nextFollowUpAt)}
                                </Typography>
                              </Box>
                            )}
                          </Paper>
                        );
                      })}
                    </Stack>
                  )}
                </Stack>
              )}

              {/* ==================== TAB 2: DEMOS & WALK-INS ==================== */}
              {currentTab === 2 && (
                <Stack spacing={3}>
                  {/* Product Demos */}
                  <Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                      <Typography variant="subtitle1" fontWeight={700} sx={{ color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                        <LaptopMac sx={{ fontSize: 20, color: '#6366f1' }} />
                        Product Demos ({demos.length})
                      </Typography>
                      <Button
                        variant="contained"
                        size="small"
                        onClick={handleOpenDemoDialog}
                        startIcon={<LaptopMac sx={{ fontSize: 15 }} />}
                        sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2, bgcolor: '#6366f1', '&:hover': { bgcolor: '#4f46e5' } }}
                      >
                        Schedule Demo
                      </Button>
                    </Box>

                    {demos.length === 0 ? (
                      <Paper elevation={0} sx={{ p: 3, textAlign: 'center', borderRadius: 2.5, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                        <Typography variant="body2" color="text.secondary">
                          No product demos scheduled for this hospital.
                        </Typography>
                      </Paper>
                    ) : (
                      <Stack spacing={1.5}>
                        {demos.map((d) => (
                          <Paper key={d._id} elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #e2e8f0', bgcolor: '#ffffff' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Chip
                                  label={d.status || 'Planned'}
                                  size="small"
                                  color={d.status === 'Done' ? 'success' : d.status === 'Not Done' ? 'error' : 'primary'}
                                  sx={{ fontWeight: 700, fontSize: 11, height: 22 }}
                                />
                                <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                                  {formatDate(d.demoDate)} {d.demoTime ? `at ${d.demoTime}` : ''}
                                </Typography>
                              </Box>
                              <Typography variant="caption" sx={{ color: '#64748b' }}>
                                Sales Agent: <strong>{d.salesAgentName || d.salesAgent?.fullName || 'Unassigned'}</strong>
                              </Typography>
                            </Box>
                            {d.remarks && (
                              <Typography variant="caption" sx={{ color: '#334155', fontStyle: 'italic', display: 'block', mb: 0.5 }}>
                                Remarks: "{d.remarks}"
                              </Typography>
                            )}
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', mt: 0.5 }}>
                              {typeof d.googleMapsUrl === 'string' && d.googleMapsUrl.startsWith('http') && (
                                <Button
                                  component="a"
                                  href={d.googleMapsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  size="small"
                                  startIcon={<Launch sx={{ fontSize: 12 }} />}
                                  sx={{ textTransform: 'none', fontSize: 11, p: 0 }}
                                >
                                  Open Maps Link
                                </Button>
                              )}
                              <Button
                                size="small"
                                onClick={() => handleOpenShareDemoModal(d)}
                                startIcon={<WhatsAppIcon sx={{ fontSize: 13 }} />}
                                sx={{ textTransform: 'none', fontSize: 11, p: 0, color: '#16a34a', fontWeight: 600 }}
                              >
                                Share Demo on WhatsApp
                              </Button>
                            </Box>
                          </Paper>
                        ))}
                      </Stack>
                    )}
                  </Box>

                  {/* Customer Walk-ins */}
                  <Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                      <Typography variant="subtitle1" fontWeight={700} sx={{ color: '#0f172a', display: 'flex', alignItems: 'center', gap: 1 }}>
                        <DirectionsWalk sx={{ fontSize: 20, color: '#059669' }} />
                        Customer Walk-ins & Visits ({walkIns.length})
                      </Typography>
                      <Button
                        variant="contained"
                        size="small"
                        onClick={handleOpenWalkInDialog}
                        startIcon={<DirectionsWalk sx={{ fontSize: 15 }} />}
                        sx={{ textTransform: 'none', fontWeight: 600, borderRadius: 2, bgcolor: '#059669', '&:hover': { bgcolor: '#047857' } }}
                      >
                        Record Walk-in
                      </Button>
                    </Box>

                    {walkIns.length === 0 ? (
                      <Paper elevation={0} sx={{ p: 3, textAlign: 'center', borderRadius: 2.5, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                        <Typography variant="body2" color="text.secondary">
                          No walk-ins or field visits recorded for this hospital.
                        </Typography>
                      </Paper>
                    ) : (
                      <Stack spacing={1.5}>
                        {walkIns.map((w) => (
                          <Paper key={w._id} elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #e2e8f0', bgcolor: '#ffffff' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1, flexWrap: 'wrap', gap: 1 }}>
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Chip
                                  label={w.status || 'Planned'}
                                  size="small"
                                  color={w.status === 'Completed' || w.status === 'Done' ? 'success' : w.status === 'Not Done' ? 'error' : 'primary'}
                                  sx={{ fontWeight: 700, fontSize: 11, height: 22 }}
                                />
                                <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                                  {formatDate(w.walkInDate)} {w.walkInTime ? `at ${w.walkInTime}` : ''}
                                </Typography>
                              </Box>
                              <Typography variant="caption" sx={{ color: '#64748b' }}>
                                Agent: <strong>{w.salesAgentName || w.salesAgent?.fullName || 'Unassigned'}</strong>
                              </Typography>
                            </Box>
                            {w.remark && (
                              <Typography variant="caption" sx={{ color: '#334155', fontStyle: 'italic', display: 'block', mb: 0.5 }}>
                                Remarks: "{w.remark}"
                              </Typography>
                            )}
                            {w.geofenceStatus && (
                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                                <GpsFixed sx={{ fontSize: 13, color: '#10b981' }} />
                                <Typography variant="caption" sx={{ color: '#64748b' }}>
                                  Geofence: <strong>{w.geofenceStatus}</strong> {w.distanceMetres != null && `(${w.distanceMetres}m away)`}
                                </Typography>
                              </Box>
                            )}
                          </Paper>
                        ))}
                      </Stack>
                    )}
                  </Box>
                </Stack>
              )}

              {/* ==================== TAB 3: TIMELINE & NOTES ==================== */}
              {currentTab === 3 && (
                <Stack spacing={2}>
                  <Typography variant="subtitle1" fontWeight={700} sx={{ color: '#0f172a' }}>
                    Activity Timeline & Audit Trail
                  </Typography>

                  {activities.length === 0 ? (
                    <Paper elevation={0} sx={{ p: 4, textAlign: 'center', borderRadius: 2.5, bgcolor: '#ffffff', border: '1px solid #e2e8f0' }}>
                      <History sx={{ fontSize: 40, color: '#94a3b8', mb: 1 }} />
                      <Typography variant="body2" color="text.secondary">
                        No activity records found yet.
                      </Typography>
                    </Paper>
                  ) : (
                    <Stack spacing={1.5}>
                      {activities.map((act) => (
                        <Paper
                          key={act._id}
                          elevation={0}
                          sx={{
                            p: 1.75,
                            borderRadius: 2,
                            border: '1px solid #e2e8f0',
                            bgcolor: '#ffffff',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 1.5,
                          }}
                        >
                          <Avatar
                            sx={{
                              width: 32,
                              height: 32,
                              fontSize: 14,
                              bgcolor:
                                act.action?.includes('Call')
                                  ? 'rgba(2, 132, 199, 0.1)'
                                  : act.action?.includes('Demo')
                                  ? 'rgba(99, 102, 241, 0.1)'
                                  : act.action?.includes('Walk-in')
                                  ? 'rgba(5, 150, 105, 0.1)'
                                  : act.action?.includes('WhatsApp')
                                  ? 'rgba(37, 211, 102, 0.12)'
                                  : 'rgba(234, 88, 12, 0.1)',
                              color:
                                act.action?.includes('Call')
                                  ? '#0284c7'
                                  : act.action?.includes('Demo')
                                  ? '#6366f1'
                                  : act.action?.includes('Walk-in')
                                  ? '#059669'
                                  : act.action?.includes('WhatsApp')
                                  ? '#15803d'
                                  : 'primary.main',
                            }}
                          >
                            {act.action?.includes('Call') ? (
                              <PhoneInTalk sx={{ fontSize: 16 }} />
                            ) : act.action?.includes('Demo') ? (
                              <LaptopMac sx={{ fontSize: 16 }} />
                            ) : act.action?.includes('Walk-in') ? (
                              <DirectionsWalk sx={{ fontSize: 16 }} />
                            ) : act.action?.includes('WhatsApp') ? (
                              <WhatsAppIcon sx={{ fontSize: 16 }} />
                            ) : (
                              <Star sx={{ fontSize: 16 }} />
                            )}
                          </Avatar>
                          <Box sx={{ flex: 1 }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                              <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                                {act.action}
                              </Typography>
                              <Typography variant="caption" sx={{ color: '#94a3b8' }}>
                                {formatDateTime(act.createdAt)}
                              </Typography>
                            </Box>
                            {act.details && (
                              <Typography variant="caption" sx={{ color: '#475569', display: 'block', mt: 0.25 }}>
                                {act.details}
                              </Typography>
                            )}
                            <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5 }}>
                              By: <strong>{act.performedBy?.fullName || act.performedBy?.username || 'System'}</strong> {act.role ? `(${act.role})` : ''}
                            </Typography>
                          </Box>
                        </Paper>
                      ))}
                    </Stack>
                  )}
                </Stack>
              )}
            </>
          )}
        </Box>

        {/* ===================== STICKY FOOTER ACTIONS ===================== */}
        <Box
          sx={{
            p: 1.5,
            px: { xs: 2, sm: 2.5 },
            borderTop: '1px solid #e2e8f0',
            bgcolor: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1,
            position: 'sticky',
            bottom: 0,
            zIndex: 10,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Button
              variant="contained"
              size="small"
              onClick={handleOpenCallDialog}
              startIcon={<PhoneInTalk sx={{ fontSize: 15 }} />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: 12 }}
            >
              Log Call
            </Button>
            <Button
              variant="outlined"
              size="small"
              onClick={() => handleOpenWhatsAppDialog('contact')}
              startIcon={<WhatsAppIcon sx={{ fontSize: 15 }} />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: 12, color: '#15803d', borderColor: '#86efac', '&:hover': { bgcolor: '#f0fdf4' } }}
            >
              WhatsApp
            </Button>
            <Button
              variant="outlined"
              size="small"
              onClick={handleOpenRescheduleDialog}
              startIcon={<Schedule sx={{ fontSize: 15 }} />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: 12 }}
            >
              Follow-up
            </Button>
            <Button
              variant="outlined"
              size="small"
              onClick={handleOpenDemoDialog}
              startIcon={<LaptopMac sx={{ fontSize: 15 }} />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: 12, color: '#6366f1', borderColor: '#c7d2fe', '&:hover': { bgcolor: '#eef2ff' } }}
            >
              Demo
            </Button>
            <Button
              variant="outlined"
              size="small"
              onClick={handleOpenWalkInDialog}
              startIcon={<DirectionsWalk sx={{ fontSize: 15 }} />}
              sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: 12, color: '#059669', borderColor: '#a7f3d0', '&:hover': { bgcolor: '#ecfdf5' } }}
            >
              Walk-in
            </Button>
            {(currentLead?.closureStatus && currentLead?.closureStatus !== 'OPEN') || currentLead?.status === 'Closed' || currentLead?.status === 'WON' || currentLead?.status === 'LOST' ? (
              <Button
                variant="outlined"
                size="small"
                color="warning"
                disabled={reopeningLead}
                onClick={handleReopen}
                startIcon={reopeningLead ? <CircularProgress size={14} color="inherit" /> : <History sx={{ fontSize: 15 }} />}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: 12 }}
              >
                {reopeningLead ? 'Reopening...' : 'Undo / Reopen Lead'}
              </Button>
            ) : (
              <Button
                variant="outlined"
                size="small"
                color="error"
                disabled={closingQuickLead}
                onClick={handleQuickCloseLead}
                startIcon={closingQuickLead ? <CircularProgress size={14} color="inherit" /> : <Cancel sx={{ fontSize: 15 }} />}
                sx={{ borderRadius: 2, textTransform: 'none', fontWeight: 600, fontSize: 12 }}
              >
                {closingQuickLead ? 'Closing...' : 'Close Lead'}
              </Button>
            )}
          </Box>

          <Button
            variant="text"
            size="small"
            onClick={onClose}
            sx={{ textTransform: 'none', color: '#64748b', fontWeight: 600 }}
          >
            Close
          </Button>
        </Box>
      </Drawer>

      {/* ===================== EXACT MATCH: ADD CALL LOG DIALOG ===================== */}
      {!onOpenCallLog && (
      <Dialog
        open={callLogOpen}
        onClose={() => !savingCall && setCallLogOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            bgcolor: 'background.paper',
            border: '1px solid',
            borderColor: 'divider',
          },
        }}
      >
        <DialogTitle
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.5,
            borderBottom: '1px solid',
            borderColor: 'divider',
            py: 2,
          }}
        >
          <Phone sx={{ color: 'primary.main' }} />
          <Typography variant="h6" fontWeight={700}>
            Add Call Log
          </Typography>
          <IconButton
            sx={{ ml: 'auto', color: 'text.secondary' }}
            onClick={() => setCallLogOpen(false)}
            disabled={savingCall}
          >
            <Close />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ pt: 2.5 }}>
          {callError && (
            <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
              {callError}
            </Alert>
          )}
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            {/* 1. Contact Person Called */}
            <Grid item xs={12}>
              <Autocomplete
                freeSolo
                size="small"
                options={contacts}
                getOptionLabel={(option) => {
                  if (typeof option === 'string') return option;
                  if (!option) return '';
                  return `${option.name}${option.isPrimary ? ' (Primary)' : ''} - ${option.phone}`;
                }}
                isOptionEqualToValue={(option, value) => {
                  if (typeof value === 'string') return option.name === value;
                  return option._id === value._id;
                }}
                value={
                  contacts.find((c) => c._id === callData.calledContactId) ||
                  callData.calledContactName ||
                  null
                }
                onChange={(event, newValue) => {
                  if (!newValue) {
                    setCallData((p) => ({
                      ...p,
                      calledContactId: '',
                      calledContactName: '',
                      calledContactPhone: '',
                    }));
                  } else if (typeof newValue === 'string') {
                    const matched = contacts.find(
                      (c) => c.name.toLowerCase() === newValue.toLowerCase()
                    );
                    if (matched) {
                      setCallData((p) => ({
                        ...p,
                        calledContactId: matched._id,
                        calledContactName: matched.name,
                        calledContactPhone: matched.phone,
                      }));
                    } else {
                      setCallData((p) => ({
                        ...p,
                        calledContactId: '',
                        calledContactName: newValue,
                      }));
                    }
                  } else if (newValue._id) {
                    setCallData((p) => ({
                      ...p,
                      calledContactId: newValue._id,
                      calledContactName: newValue.name,
                      calledContactPhone: newValue.phone,
                    }));
                  }
                }}
                onInputChange={(event, newInputValue, reason) => {
                  if (reason === 'input') {
                    const matched = contacts.find(
                      (c) =>
                        c.name.toLowerCase() === newInputValue.toLowerCase() ||
                        `${c.name}${c.isPrimary ? ' (Primary)' : ''} - ${c.phone}`.toLowerCase() ===
                          newInputValue.toLowerCase()
                    );
                    if (matched) {
                      setCallData((p) => ({
                        ...p,
                        calledContactId: matched._id,
                        calledContactName: matched.name,
                        calledContactPhone: matched.phone,
                      }));
                    } else {
                      setCallData((p) => ({
                        ...p,
                        calledContactId: '',
                        calledContactName: newInputValue,
                      }));
                    }
                  }
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    required
                    label="Contact Person Called"
                    placeholder="Select or type contact person..."
                    helperText={
                      !callData.calledContactId && callData.calledContactName
                        ? 'New contact name (will be saved for this lead)'
                        : contacts.length === 0
                        ? 'No saved contacts. Type contact person name above.'
                        : 'Select or type to search / add contact'
                    }
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                  />
                )}
                renderOption={(props, option) => (
                  <li {...props} key={option._id}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', width: '100%', py: 0.5 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography fontSize={13} fontWeight={option.isPrimary ? 600 : 500}>
                          {option.name}
                        </Typography>
                        {option.isPrimary && (
                          <Chip
                            label="Primary"
                            size="small"
                            color="primary"
                            sx={{ height: 18, fontSize: 10, fontWeight: 600 }}
                          />
                        )}
                      </Box>
                      <Typography variant="caption" color="text.secondary">
                        {option.phone} {option.designation ? `• ${option.designation}` : ''}
                      </Typography>
                    </Box>
                  </li>
                )}
              />
            </Grid>

            {!callData.calledContactId && Boolean(callData.calledContactName) && (
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  size="small"
                  label="Contact Phone"
                  placeholder="Enter phone number (optional)"
                  value={callData.calledContactPhone || ''}
                  onChange={(e) =>
                    setCallData((p) => ({ ...p, calledContactPhone: e.target.value }))
                  }
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                />
              </Grid>
            )}

            {/* Row 1: Left = Call Date, Right = Call Time */}
            <Grid item xs={12} sm={6}>
              <CalendarDatePicker
                fullWidth
                required
                size="small"
                label="Call Date *"
                value={callData.callDate}
                onChange={(e) => setCallData((p) => ({ ...p, callDate: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                required
                size="small"
                label="Call Time (24-hour) *"
                type="time"
                value={callData.callTime}
                onChange={(e) => setCallData((p) => ({ ...p, callTime: e.target.value }))}
                InputLabelProps={{ shrink: true }}
                inputProps={{ step: 300 }}
                helperText="24-hour format (e.g. 14:30)"
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
              />
            </Grid>

            {/* Row 2: Left = Disposition, Right = Lead Temperature */}
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth required size="small">
                <InputLabel>Disposition *</InputLabel>
                <Select
                  value={callData.disposition}
                  label="Disposition *"
                  onChange={(e) => setCallData((p) => ({ ...p, disposition: e.target.value }))}
                  sx={{ borderRadius: 2 }}
                >
                  {CALL_DISPOSITIONS.map((d) => (
                    <MenuItem key={d} value={d}>
                      {d}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} sm={6}>
              <FormControl fullWidth size="small">
                <InputLabel>Lead Temperature</InputLabel>
                <Select
                  value={callData.leadTemperature || ''}
                  label="Lead Temperature"
                  onChange={(e) => setCallData((p) => ({ ...p, leadTemperature: e.target.value }))}
                  sx={{ borderRadius: 2 }}
                >
                  <MenuItem value=""><em>No change ({currentLead?.leadTemperature || 'Unclassified'})</em></MenuItem>
                  <MenuItem value="Hot">🔥 Hot</MenuItem>
                  <MenuItem value="Warm">🟠 Warm</MenuItem>
                  <MenuItem value="Cold">❄️ Cold</MenuItem>
                </Select>
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5, fontSize: 11 }}>
                  Current: <strong>{currentLead?.leadTemperature ? (currentLead.leadTemperature.toUpperCase() === 'HOT' ? '🔥 Hot' : currentLead.leadTemperature.toUpperCase() === 'WARM' ? '🟠 Warm' : '❄️ Cold') : 'Unclassified'}</strong>
                </Typography>
              </FormControl>
            </Grid>

            <Grid item xs={12} sm={6}>
              <FormControl fullWidth size="small">
                <InputLabel>Existing Software</InputLabel>
                <Select
                  value={callData.existingSoftwareUsed}
                  label="Existing Software"
                  onChange={(e) =>
                    setCallData((p) => ({ ...p, existingSoftwareUsed: e.target.value }))
                  }
                  sx={{ borderRadius: 2 }}
                >
                  <MenuItem value="">
                    <em>No change</em>
                  </MenuItem>
                  {SOFTWARE_OPTIONS.map((o) => (
                    <MenuItem key={o} value={o}>
                      {o}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            {/* Software Name if Yes */}
            {callData.existingSoftwareUsed === 'Yes' && (
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  size="small"
                  label="Software Name"
                  placeholder="Software currently in use"
                  value={callData.softwareName}
                  onChange={(e) => setCallData((p) => ({ ...p, softwareName: e.target.value }))}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                />
              </Grid>
            )}

            {/* Row 3: Call Remark (full width) */}
            <Grid item xs={12}>
              <TextField
                fullWidth
                required
                label="Call Remark *"
                multiline
                rows={3}
                placeholder="Call Remark *"
                value={callData.remark}
                onChange={(e) => setCallData((p) => ({ ...p, remark: e.target.value }))}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
              />
            </Grid>

            {/* Row 4: Next Follow-up Date & Next Follow-up Time */}
            <Grid item xs={12} sm={6}>
              <CalendarDatePicker
                fullWidth
                size="small"
                label="Next Follow-up Date"
                value={callData.followUpDate}
                onChange={(e) => setCallData((p) => ({ ...p, followUpDate: e.target.value }))}
                min={formatDateToYYYYMMDD(new Date())}
                helperText="Schedule next follow-up date"
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                size="small"
                label="Next Follow-up Time (24-hour)"
                type="time"
                value={callData.followUpTime}
                onChange={(e) => setCallData((p) => ({ ...p, followUpTime: e.target.value }))}
                InputLabelProps={{ shrink: true }}
                inputProps={{ step: 300 }}
                helperText="24-hour format (e.g. 14:30)"
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2, borderTop: '1px solid', borderColor: 'divider' }}>
          <Button
            onClick={() => setCallLogOpen(false)}
            disabled={savingCall}
            sx={{ borderRadius: 2, textTransform: 'none', color: 'text.secondary' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSaveCallLog}
            disabled={savingCall}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              bgcolor: 'primary.main',
              color: 'primary.contrastText',
              '&:hover': { bgcolor: 'primary.dark' },
            }}
          >
            {savingCall ? <CircularProgress size={20} color="inherit" /> : 'Save Call Log'}
          </Button>
        </DialogActions>
      </Dialog>
      )}

      {/* ===================== DIALOG: RESCHEDULE FOLLOW-UP ===================== */}
      <Dialog open={rescheduleDialogOpen} onClose={() => !savingReschedule && setRescheduleDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Schedule sx={{ color: 'primary.main' }} />
          Schedule / Reschedule Follow-up
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Grid container spacing={2}>
              <Grid item xs={6}>
                <CalendarDatePicker
                  label="Follow-up Date"
                  size="small"
                  fullWidth
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                />
              </Grid>
              <Grid item xs={6}>
                <TextField
                  label="Follow-up Time"
                  type="time"
                  size="small"
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  value={rescheduleTime}
                  onChange={(e) => setRescheduleTime(e.target.value)}
                />
              </Grid>
            </Grid>
            <TextField
              label="Reason / Notes for Follow-up"
              multiline
              rows={2}
              fullWidth
              size="small"
              value={rescheduleRemark}
              onChange={(e) => setRescheduleRemark(e.target.value)}
              placeholder="e.g. Client asked to call back after 4 PM"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setRescheduleDialogOpen(false)} disabled={savingReschedule}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveReschedule} disabled={savingReschedule}>
            {savingReschedule ? <CircularProgress size={20} /> : 'Save Follow-up'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ===================== DIALOG: SCHEDULE DEMO ===================== */}
      <Dialog open={demoDialogOpen} onClose={() => !savingDemo && setDemoDialogOpen(false)} maxWidth="sm" fullWidth sx={{ zIndex: 1500 }}>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <LaptopMac sx={{ color: '#6366f1' }} />
          Schedule Product Demo — {(demoLeadSnapshot || currentLead)?.organizationName || 'Hospital'}
        </DialogTitle>
        <DialogContent dividers>
          {demoError && (
            <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>
              {demoError}
            </Alert>
          )}

          {scheduledDemoResult ? (() => {
            const targetLead = demoLeadSnapshot || currentLead;
            const availableContacts = (contacts && contacts.length > 0) ? contacts : (targetLead?.contacts || []);
            const hospitalPhone = targetLead?.phone || targetLead?.contactPhone || contactPhone || '';
            const sortedAgents = [...(activeAgents || [])].sort((a, b) => {
              const aIsSales = a.agentRole?.toLowerCase().includes('sales') ? 0 : 1;
              const bIsSales = b.agentRole?.toLowerCase().includes('sales') ? 0 : 1;
              return aIsSales - bIsSales;
            });
            const selectedRecipient = resolveSelectedDemoRecipient();
            const recipientNorm = normalizeWhatsAppPhone(selectedRecipient.phone);
            const selectorValue =
              demoShareRecipientMode === 'manual'
                ? 'manual'
                : demoShareRecipientMode === 'hospital'
                ? 'hospital'
                : demoShareRecipientMode === 'agent' && demoShareAgentId
                ? `agent:${demoShareAgentId}`
                : demoShareContactId
                ? `contact:${demoShareContactId}`
                : 'manual';

            return (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Alert severity="success" sx={{ borderRadius: 2 }}>
                <Typography variant="subtitle2" fontWeight={700}>
                  Demo Details Ready to Share!
                </Typography>
                <Typography variant="caption" sx={{ display: 'block', mt: 0.5 }}>
                  <strong>{targetLead?.organizationName}</strong> • {formatDate(scheduledDemoResult.demoDate)} at {scheduledDemoResult.demoTime}
                </Typography>
              </Alert>

              {demoShareError && (
                <Alert severity="error" sx={{ borderRadius: 2 }}>
                  {demoShareError}
                </Alert>
              )}

              <FormControl fullWidth size="small">
                <InputLabel>WhatsApp Recipient</InputLabel>
                <Select
                  value={selectorValue}
                  label="WhatsApp Recipient"
                  onChange={(e) => {
                    const val = e.target.value;
                    setDemoShareError(null);
                    if (val === 'manual') {
                      setDemoShareRecipientMode('manual');
                      setDemoShareContactId('');
                      setDemoShareAgentId('');
                    } else if (val === 'hospital') {
                      setDemoShareRecipientMode('hospital');
                      setDemoShareContactId('');
                      setDemoShareAgentId('');
                      setDemoShareMessage(buildDemoShareMessage('hospital', '', scheduledDemoResult, targetLead));
                    } else if (val.startsWith('agent:')) {
                      const agId = val.replace('agent:', '');
                      setDemoShareRecipientMode('agent');
                      setDemoShareAgentId(agId);
                      setDemoShareContactId('');
                      setDemoShareMessage(buildDemoShareMessage('agent', agId, scheduledDemoResult, targetLead));
                    } else if (val.startsWith('contact:')) {
                      setDemoShareRecipientMode('contact');
                      setDemoShareContactId(val.replace('contact:', ''));
                      setDemoShareAgentId('');
                      setDemoShareMessage(buildDemoShareMessage('contact', '', scheduledDemoResult, targetLead));
                    }
                  }}
                >
                  {availableContacts.map((c) => (
                    <MenuItem key={`contact-${c._id}`} value={`contact:${c._id}`}>
                      {c.name} — {c.phone || 'No phone'} {c.isPrimary ? '★ Primary' : ''}
                    </MenuItem>
                  ))}
                  {hospitalPhone && (
                    <MenuItem value="hospital">
                      Primary Hospital Number — {hospitalPhone}
                    </MenuItem>
                  )}
                  {sortedAgents.length > 0 && <Divider />}
                  {sortedAgents.map((a) => {
                    const agPhone = a.phone && !String(a.phone).includes('@') ? a.phone : 'No phone';
                    return (
                      <MenuItem key={`agent-${a._id}`} value={`agent:${a._id}`}>
                        👤 {a.fullName || a.username} ({a.agentRole || 'Agent'}) — {agPhone}
                      </MenuItem>
                    );
                  })}
                  <Divider />
                  <MenuItem value="manual">
                    + Enter WhatsApp Number Manually...
                  </MenuItem>
                </Select>
              </FormControl>

              {demoShareRecipientMode === 'manual' && (
                <TextField
                  fullWidth
                  size="small"
                  label="WhatsApp Phone Number *"
                  placeholder="+91 98765 43210"
                  value={demoShareManualPhone}
                  onChange={(e) => {
                    setDemoShareManualPhone(e.target.value);
                    if (demoShareError) setDemoShareError(null);
                  }}
                  helperText="Enter 10-digit Indian number or include country code (e.g. +91, spaces, hyphens allowed)."
                />
              )}

              <Box
                sx={{
                  px: 1.5,
                  py: 1,
                  borderRadius: 2,
                  bgcolor: recipientNorm.isValid ? '#f0fdf4' : '#fef2f2',
                  border: '1px solid',
                  borderColor: recipientNorm.isValid ? '#bbf7d0' : '#fecaca',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 1,
                }}
              >
                <Typography variant="caption" sx={{ color: '#334155' }}>
                  <strong>Selected recipient:</strong> {selectedRecipient.name} •{' '}
                  {recipientNorm.isValid ? recipientNorm.displayPhone : (selectedRecipient.phone || 'No phone number')}
                </Typography>
                <Chip
                  size="small"
                  label={recipientNorm.isValid ? 'Valid WhatsApp Number' : 'Invalid / Missing Number'}
                  color={recipientNorm.isValid ? 'success' : 'error'}
                  sx={{ height: 20, fontSize: 10, fontWeight: 600 }}
                />
              </Box>

              <TextField
                fullWidth
                multiline
                rows={6}
                size="small"
                label="WhatsApp Message (Editable)"
                value={demoShareMessage}
                onChange={(e) => setDemoShareMessage(e.target.value)}
                helperText="Auto-prepared based on recipient (Hospital Invitation or Sales Agent Notification). You can customize any text before opening WhatsApp."
              />
            </Stack>
            );
          })() : (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <FormControl fullWidth size="small">
                <InputLabel>Assigned Sales Agent</InputLabel>
                <Select
                  value={demoSalesAgent}
                  label="Assigned Sales Agent"
                  onChange={(e) => setDemoSalesAgent(e.target.value)}
                >
                  {activeAgents.map((a) => (
                    <MenuItem key={a._id} value={a._id}>
                      {a.fullName || a.username} ({a.agentRole || 'Agent'})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <Grid container spacing={2}>
                <Grid item xs={6}>
                  <CalendarDatePicker
                    label="Demo Date"
                    size="small"
                    fullWidth
                    value={demoDate}
                    onChange={(e) => setDemoDate(e.target.value)}
                  />
                </Grid>
                <Grid item xs={6}>
                  <TextField
                    label="Demo Time"
                    type="time"
                    size="small"
                    fullWidth
                    InputLabelProps={{ shrink: true }}
                    value={demoTime}
                    onChange={(e) => setDemoTime(e.target.value)}
                  />
                </Grid>
              </Grid>

              <TextField
                label="Google Maps Location URL (Optional)"
                size="small"
                fullWidth
                value={demoGoogleMapsUrl}
                onChange={(e) => setDemoGoogleMapsUrl(e.target.value)}
                placeholder="https://www.google.com/maps/search/?api=1&query=..."
                helperText={
                  !demoGoogleMapsUrl
                    ? 'Optional: No verified coordinates or address found for this hospital.'
                    : 'Auto-populated from hospital location.'
                }
              />

              <TextField
                label="Demo Agenda & Special Instructions"
                multiline
                rows={2}
                fullWidth
                size="small"
                value={demoRemarks}
                onChange={(e) => setDemoRemarks(e.target.value)}
                placeholder="Doctor preferences, specific modules to showcase, etc."
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          {scheduledDemoResult ? (
            <>
              <Button
                variant="contained"
                onClick={() => handleShareDemoWhatsApp(scheduledDemoResult)}
                startIcon={<WhatsAppIcon />}
                sx={{ bgcolor: '#16a34a', '&:hover': { bgcolor: '#15803d' }, textTransform: 'none', fontWeight: 600 }}
              >
                Share Demo on WhatsApp
              </Button>
              <Button onClick={() => setDemoDialogOpen(false)} sx={{ textTransform: 'none', fontWeight: 600 }}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => setDemoDialogOpen(false)} disabled={savingDemo}>Cancel</Button>
              <Button variant="contained" onClick={handleSaveDemo} disabled={savingDemo} sx={{ bgcolor: '#6366f1', '&:hover': { bgcolor: '#4f46e5' } }}>
                {savingDemo ? <CircularProgress size={20} color="inherit" /> : 'Schedule Demo'}
              </Button>
            </>
          )}
        </DialogActions>
      </Dialog>

      {/* ===================== DIALOG: RECORD WALK-IN ===================== */}
      <Dialog open={walkInDialogOpen} onClose={() => !savingWalkIn && setWalkInDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <DirectionsWalk sx={{ color: '#059669' }} />
          Record Customer Walk-in / Field Visit
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Sales Agent</InputLabel>
              <Select
                value={walkInSalesAgent}
                label="Sales Agent"
                onChange={(e) => setWalkInSalesAgent(e.target.value)}
              >
                {activeAgents.map((a) => (
                  <MenuItem key={a._id} value={a._id}>
                    {a.fullName || a.username} ({a.agentRole || 'Agent'})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Grid container spacing={2}>
              <Grid item xs={6}>
                <CalendarDatePicker
                  label="Walk-in Date"
                  size="small"
                  fullWidth
                  value={walkInDate}
                  onChange={(e) => setWalkInDate(e.target.value)}
                />
              </Grid>
              <Grid item xs={6}>
                <TextField
                  label="Walk-in Time"
                  type="time"
                  size="small"
                  fullWidth
                  InputLabelProps={{ shrink: true }}
                  value={walkInTime}
                  onChange={(e) => setWalkInTime(e.target.value)}
                />
              </Grid>
            </Grid>

            <TextField
              label="Visit Discussion & Remarks"
              multiline
              rows={3}
              fullWidth
              size="small"
              value={walkInRemarks}
              onChange={(e) => setWalkInRemarks(e.target.value)}
              placeholder="Who did you meet? What were the key points discussed?"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setWalkInDialogOpen(false)} disabled={savingWalkIn}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveWalkIn} disabled={savingWalkIn} sx={{ bgcolor: '#059669', '&:hover': { bgcolor: '#047857' } }}>
            {savingWalkIn ? <CircularProgress size={20} /> : 'Save Walk-in'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ===================== DIALOG: CLOSE WON / LOST ===================== */}
      <Dialog open={closeDialogOpen} onClose={() => !savingClose && setCloseDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          {closeMode === 'won' ? <EmojiEvents sx={{ color: '#059669' }} /> : <Cancel sx={{ color: '#dc2626' }} />}
          Close Lead as {closeMode === 'won' ? 'Won' : 'Lost'}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {closeMode === 'won' ? (
              <>
                <TextField
                  label="Deal Value (₹)"
                  type="number"
                  fullWidth
                  size="small"
                  value={dealValue}
                  onChange={(e) => setDealValue(e.target.value)}
                  placeholder="e.g. 50000"
                />
                <TextField
                  label="Product / Plan"
                  fullWidth
                  size="small"
                  value={product}
                  onChange={(e) => setProduct(e.target.value)}
                  placeholder="e.g. TeleCRM Hospital Suite"
                />
              </>
            ) : (
              <FormControl fullWidth size="small">
                <InputLabel>Lost Reason</InputLabel>
                <Select
                  value={lostReason}
                  label="Lost Reason"
                  onChange={(e) => setLostReason(e.target.value)}
                >
                  {LOST_REASONS.map((r) => (
                    <MenuItem key={r} value={r}>{r}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            <TextField
              label="Closing Remarks"
              multiline
              rows={2}
              fullWidth
              size="small"
              value={closingRemark}
              onChange={(e) => setClosingRemark(e.target.value)}
              placeholder="Final remarks for this outcome"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setCloseDialogOpen(false)} disabled={savingClose}>Cancel</Button>
          <Button
            variant="contained"
            color={closeMode === 'won' ? 'success' : 'error'}
            onClick={handleSaveClose}
            disabled={savingClose}
          >
            {savingClose ? <CircularProgress size={20} /> : `Confirm ${closeMode === 'won' ? 'Won' : 'Lost'}`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ===================== DIALOG: TRANSFER LEAD ===================== */}
      <Dialog open={transferDialogOpen} onClose={() => !savingTransfer && setTransferDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <SwapHoriz sx={{ color: '#8b5cf6' }} />
          Transfer Lead Ownership
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Target Agent</InputLabel>
              <Select
                value={transferTargetAgent}
                label="Target Agent"
                onChange={(e) => setTransferTargetAgent(e.target.value)}
              >
                {activeAgents
                  .filter((a) => a._id !== currentLead?.currentOwner?._id && a._id !== currentLead?.currentOwner)
                  .map((a) => (
                    <MenuItem key={a._id} value={a._id}>
                      {a.fullName || a.username} ({a.agentRole || 'Agent'})
                    </MenuItem>
                  ))}
              </Select>
            </FormControl>

            <TextField
              label="Reason for Transfer"
              size="small"
              fullWidth
              value={transferReason}
              onChange={(e) => setTransferReason(e.target.value)}
            />

            <TextField
              label="Transfer Remarks (Optional)"
              multiline
              rows={2}
              size="small"
              fullWidth
              value={transferRemarks}
              onChange={(e) => setTransferRemarks(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setTransferDialogOpen(false)} disabled={savingTransfer}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveTransfer} disabled={savingTransfer} sx={{ bgcolor: '#8b5cf6', '&:hover': { bgcolor: '#7c3aed' } }}>
            {savingTransfer ? <CircularProgress size={20} /> : 'Transfer Lead'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ===================== DIALOG: EDIT LEAD INFO ===================== */}
      <Dialog open={editDialogOpen} onClose={() => !savingEdit && setEditDialogOpen(false)} maxWidth="sm" fullWidth sx={{ zIndex: 1500 }}>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Edit sx={{ color: 'primary.main' }} />
          Edit Hospital Information
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Hospital / Organization Name *"
              size="small"
              fullWidth
              value={editOrgName}
              onChange={(e) => setEditOrgName(e.target.value)}
            />

            <TextField
              label="Primary Contact Number"
              size="small"
              fullWidth
              value={editContactNumber}
              onChange={(e) => setEditContactNumber(e.target.value)}
              placeholder="e.g. 9876543210"
            />

            <Grid container spacing={2}>
              <Grid item xs={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Type</InputLabel>
                  <Select
                    value={editOrgType}
                    label="Type"
                    onChange={(e) => setEditOrgType(e.target.value)}
                  >
                    {ORGANIZATION_TYPES.map((t) => (
                      <MenuItem key={t} value={t}>{t}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={6}>
                <FormControl fullWidth size="small">
                  <InputLabel>Industry</InputLabel>
                  <Select
                    value={editIndustry}
                    label="Industry"
                    onChange={(e) => setEditIndustry(e.target.value)}
                  >
                    {INDUSTRIES.map((ind) => (
                      <MenuItem key={ind} value={ind}>{ind}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>

            <TextField
              label="Full Address"
              size="small"
              multiline
              rows={2}
              fullWidth
              value={editAddress}
              onChange={(e) => setEditAddress(e.target.value)}
            />

            <FormControl fullWidth size="small">
              <InputLabel>Lead Source</InputLabel>
              <Select
                value={editLeadSource}
                label="Lead Source"
                onChange={(e) => setEditLeadSource(e.target.value)}
              >
                {LEAD_SOURCES.map((s) => (
                  <MenuItem key={s} value={s}>{s}</MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              label="Remarks"
              size="small"
              multiline
              rows={2}
              fullWidth
              value={editRemarks}
              onChange={(e) => setEditRemarks(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setEditDialogOpen(false)} disabled={savingEdit}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveEdit} disabled={savingEdit}>
            {savingEdit ? <CircularProgress size={20} /> : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ===================== DIALOG: ADD / EDIT CONTACT ===================== */}
      <Dialog open={contactDialogOpen} onClose={() => !savingContact && setContactDialogOpen(false)} maxWidth="sm" fullWidth sx={{ zIndex: 1500 }}>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          {editingContactId ? <Edit sx={{ color: 'primary.main' }} /> : <PersonAdd sx={{ color: 'primary.main' }} />}
          {editingContactId ? 'Edit Contact Person' : 'Add Contact Person'}
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              label="Contact Name *"
              size="small"
              fullWidth
              value={newContactName}
              onChange={(e) => setNewContactName(e.target.value)}
            />
            <TextField
              label="Designation (e.g. Medical Superintendent, Receptionist)"
              size="small"
              fullWidth
              value={newContactDesignation}
              onChange={(e) => setNewContactDesignation(e.target.value)}
            />
            <TextField
              label="Phone Number *"
              size="small"
              fullWidth
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(e.target.value)}
            />
            <TextField
              label="Alternate Phone (Optional)"
              size="small"
              fullWidth
              value={newContactAltPhone}
              onChange={(e) => setNewContactAltPhone(e.target.value)}
            />
            <TextField
              label="Email (Optional)"
              type="email"
              size="small"
              fullWidth
              value={newContactEmail}
              onChange={(e) => setNewContactEmail(e.target.value)}
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={newContactIsPrimary}
                  onChange={(e) => setNewContactIsPrimary(e.target.checked)}
                />
              }
              label="Set as Primary Contact for this Hospital"
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setContactDialogOpen(false)} disabled={savingContact}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveContact} disabled={savingContact}>
            {savingContact ? <CircularProgress size={20} /> : (editingContactId ? 'Save Contact' : 'Add Contact')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ===================== DIALOG: WHATSAPP ===================== */}
      <Dialog open={whatsAppDialogOpen} onClose={() => !sendingWhatsApp && setWhatsAppDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 1 }}>
          <WhatsAppIcon sx={{ color: '#25D366' }} />
          Send WhatsApp Message
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Recipient</InputLabel>
              <Select
                value={whatsAppRecipientType}
                label="Recipient"
                onChange={(e) => {
                  handleOpenWhatsAppDialog(e.target.value);
                }}
              >
                <MenuItem value="contact">Hospital Contact ({contactName || 'Primary'})</MenuItem>
                <MenuItem value="sales_agent">Assigned Sales Agent</MenuItem>
              </Select>
            </FormControl>

            <TextField
              label="Phone Number"
              size="small"
              fullWidth
              value={whatsAppRecipientPhone}
              onChange={(e) => setWhatsAppRecipientPhone(e.target.value)}
              helperText="Indian 10-digit number or with country code"
            />

            <TextField
              label="Message Preview"
              size="small"
              multiline
              rows={5}
              fullWidth
              value={whatsAppMessage}
              onChange={(e) => setWhatsAppMessage(e.target.value)}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setWhatsAppDialogOpen(false)} disabled={sendingWhatsApp}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSendWhatsApp}
            disabled={sendingWhatsApp}
            startIcon={<Send sx={{ fontSize: 16 }} />}
            sx={{ bgcolor: '#25D366', color: '#ffffff', '&:hover': { bgcolor: '#1ebe5d' } }}
          >
            {sendingWhatsApp ? <CircularProgress size={20} color="inherit" /> : 'Open WhatsApp'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Direct Lead Action & Classification Modal */}
      <LeadActionModal
        open={leadActionOpen}
        onClose={() => setLeadActionOpen(false)}
        lead={currentLead}
        onUpdated={notifyUpdated}
      />
    </>
  );
}

