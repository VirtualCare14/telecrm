import React, { useEffect, useState, useCallback } from 'react';
import {
  Typography, Grid, Paper, Button, Box, FormControl, InputLabel,
  Select, MenuItem, TextField, Chip, Skeleton, Divider, Tooltip,
  ClickAwayListener, Popper, List, ListItemButton, ListItemIcon,
  ListItemText, InputAdornment, IconButton, CircularProgress, Pagination
} from '@mui/material';
import {
  Business, CalendarMonth, Warning, People, CheckCircle, Cancel,
  FilterList, PersonOff, PersonAdd, PhoneInTalk, EventRepeat,
  OndemandVideo, TaskAlt, DirectionsWalk, CheckCircleOutline,
  WarningAmber, Insights, AssessmentOutlined, FileDownload,
  Whatshot, AcUnit, Add, Search as SearchIcon, Clear,
  Refresh as RefreshIcon, SwapHoriz, Business as BusinessIcon
} from '@mui/icons-material';
import { useNavigate, useLocation } from 'react-router-dom';
import KpiCard from '../components/dashboard/KpiCard';
import LeadTable from '../components/LeadTable';
import AgentPerformanceTable from '../components/dashboard/AgentPerformanceTable';
import ExportRawDumpModal from '../components/ExportRawDumpModal';
import DashboardActivityModal from '../components/DashboardActivityModal';
import LeadCategoryListingModal from '../components/LeadCategoryListingModal';
import CalendarDatePicker from '../components/CalendarDatePicker';
import { useHospitalDetail } from '../context/HospitalDetailContext';
import { getAdminDashboard } from '../services/dashboardService';
import { getAgents } from '../services/agentService';
import { listLeads } from '../services/leadsService';
import { DATE_FILTERS, CALL_DISPOSITIONS } from '../utils/constants';
import { getDateRangeFromFilter } from '../utils/dateHelpers';

const ACTIVE_LEAD_TABS = [
  { id: 'all', label: 'All' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'unassigned', label: 'Unassigned' },
];

export default function AdminDashboard() {
  const [kpis, setKpis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [agents, setAgents] = useState([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [filterAgentId, setFilterAgentId] = useState('');
  const [dateFilter, setDateFilter] = useState('today');
  const [singleDate, setSingleDate] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }));
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7));
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [activeLeadTab, setActiveLeadTab] = useState('all');
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [activityModal, setActivityModal] = useState({
    open: false,
    metric: '',
    label: '',
    icon: null,
    color: '#2563eb',
  });
  // Lead Category Listing Modal state (Total, Hot, Warm, Cold)
  const [categoryModal, setCategoryModal] = useState({
    open: false,
    category: 'all',
  });

  // Search & Upper Toolbar State (Parity with Calling Agent Dashboard)
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [searchAnchorEl, setSearchAnchorEl] = useState(null);
  const [searchSuggestions, setSearchSuggestions] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [searchFocused, setSearchFocused] = useState(false);

  // Upper Filter State
  const [dispositionFilter, setDispositionFilter] = useState('');
  const [followUpFilter, setFollowUpFilter] = useState('');

  // Admin Leads Module State (Full pagination across all accessible leads)
  const [adminLeads, setAdminLeads] = useState([]);
  const [adminLeadsLoading, setAdminLeadsLoading] = useState(false);
  const [leadPage, setLeadPage] = useState(1);
  const [leadPageSize, setLeadPageSize] = useState(10);
  const [leadTotalCount, setLeadTotalCount] = useState(0);
  const [leadTotalPages, setLeadTotalPages] = useState(1);

  const { openHospitalDetail } = useHospitalDetail();
  const navigate = useNavigate();
  const location = useLocation();

  const handleOpenCategoryModal = (cat) => {
    setCategoryModal({ open: true, category: cat });
  };

  const handleCloseCategoryModal = () => {
    setCategoryModal((prev) => ({ ...prev, open: false }));
  };

  const handleSelectModalCategory = (cat) => {
    setCategoryModal((prev) => ({ ...prev, category: cat }));
  };

  const buildDateParams = useCallback(() => {
    const params = {};
    const effectiveFilter = dateFilter || 'today';

    if (effectiveFilter === 'custom') {
      if (customStart) params.startDate = customStart;
      if (customEnd) params.endDate = customEnd;
      params.dateFilter = 'custom';
    } else {
      const range = getDateRangeFromFilter(effectiveFilter, { customStart, customEnd });
      if (range.startDate) params.startDate = range.startDate;
      if (range.endDate) params.endDate = range.endDate;
      params.dateFilter = effectiveFilter;
    }
    return params;
  }, [dateFilter, customStart, customEnd]);

  const fetchDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const dateParams = buildDateParams();
      const params = { ...dateParams };
      if (filterAgentId) params.agentId = filterAgentId;
      const data = await getAdminDashboard(params);
      setKpis(data);
    } catch (e) {
      console.error('Dashboard error', e);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [buildDateParams, filterAgentId]);

  const fetchAdminLeads = useCallback(async (silent = false) => {
    if (!silent) setAdminLeadsLoading(true);
    try {
      const params = {
        page: leadPage,
        limit: leadPageSize,
      };

      if (appliedSearch) {
        params.search = appliedSearch;
      }
      if (dispositionFilter) {
        params.latestDisposition = dispositionFilter;
      }
      if (followUpFilter) {
        params.followUpType = followUpFilter;
      }

      // If no custom search or filters are active, use activeLeadTab filter
      if (!appliedSearch && !dispositionFilter && !followUpFilter) {
        if (activeLeadTab === 'upcoming') {
          params.followUpType = 'upcoming';
        } else if (activeLeadTab === 'overdue') {
          params.followUpType = 'overdue';
        } else if (activeLeadTab === 'unassigned') {
          params.unassigned = 'true';
        }
      }

      const data = await listLeads(params);
      setAdminLeads(data.leads || []);
      setLeadTotalCount(data.total ?? (data.leads ? data.leads.length : 0));
      setLeadTotalPages(data.totalPages || Math.ceil((data.total || 0) / leadPageSize) || 1);
    } catch (e) {
      console.error('Admin leads error', e);
    } finally {
      if (!silent) setAdminLeadsLoading(false);
    }
  }, [leadPage, leadPageSize, appliedSearch, dispositionFilter, followUpFilter, activeLeadTab]);

  const fetchAgents = useCallback(async (silent = false) => {
    if (!silent) setAgentsLoading(true);
    try {
      const dateParams = buildDateParams();
      const data = await getAgents(dateParams);
      setAgents(data || []);
    } catch (e) {
      console.error('Fetch agents error', e);
    } finally {
      if (!silent) setAgentsLoading(false);
    }
  }, [buildDateParams]);

  // Live Hospital Search Suggestions (reuses existing listLeads API with admin global scope)
  useEffect(() => {
    const trimmed = search.trim();
    if (!trimmed) {
      setSearchSuggestions([]);
      setSearchLoading(false);
      setSearchError(null);
      return;
    }

    let isCurrent = true;
    setSearchLoading(true);
    setSearchError(null);

    const timer = setTimeout(async () => {
      try {
        const res = await listLeads({ search: trimmed, limit: 8, page: 1 });
        if (isCurrent) {
          setSearchSuggestions(res.leads || []);
          setSearchLoading(false);
        }
      } catch (err) {
        if (isCurrent) {
          setSearchError('Failed to search hospitals. Please try again.');
          setSearchLoading(false);
        }
      }
    }, 300);

    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [search]);

  const handleSelectSuggestion = (lead) => {
    setSearchFocused(false);
    openHospitalDetail(lead._id, lead);
  };

  const handleExecuteSearch = () => {
    setSearchFocused(false);
    setAppliedSearch(search.trim());
    setLeadPage(1);
    const el = document.getElementById('admin-leads-module-container');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleClearSearch = () => {
    setSearch('');
    setAppliedSearch('');
    setSearchSuggestions([]);
    setSearchFocused(false);
    setLeadPage(1);
  };

  const handleClearAllFilters = () => {
    setSearch('');
    setAppliedSearch('');
    setSearchSuggestions([]);
    setSearchFocused(false);
    setDispositionFilter('');
    setFollowUpFilter('');
    setLeadPage(1);
  };

  const handleRefresh = () => {
    fetchDashboard();
    fetchAgents();
    fetchAdminLeads();
  };

  useEffect(() => {
    fetchDashboard();
    fetchAgents();
  }, [fetchDashboard, fetchAgents, location.key, location.state]);

  useEffect(() => {
    fetchAdminLeads();
  }, [fetchAdminLeads]);

  useEffect(() => {
    const onLeadUpdate = () => {
      fetchDashboard(true);
      fetchAdminLeads(true);
    };
    window.addEventListener('telecrm:lead-updated', onLeadUpdate);
    return () => window.removeEventListener('telecrm:lead-updated', onLeadUpdate);
  }, [fetchDashboard, fetchAdminLeads]);

  // Automatic cross-agent synchronization: silent background polling & window focus refresh (no UI blink)
  useEffect(() => {
    let lastSyncAt = Date.now();
    const handleSync = (force = false) => {
      const now = Date.now();
      if (!force && now - lastSyncAt < 10000) return;
      lastSyncAt = now;
      fetchDashboard(true);
      fetchAgents(true);
      fetchAdminLeads(true);
    };

    const handleFocus = () => handleSync(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleSync(false);
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intervalId = setInterval(() => {
      handleSync(true);
    }, 30000);

    return () => {
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(intervalId);
    };
  }, [fetchDashboard, fetchAgents, fetchAdminLeads]);

  const displayedAgents = filterAgentId
    ? agents.filter((a) => a._id === filterAgentId)
    : agents;

  const selectedAgentObj = agents.find((a) => a._id === filterAgentId);
  const selectedAgentName = selectedAgentObj ? (selectedAgentObj.fullName || selectedAgentObj.username) : 'All Agents';

  let selectedDateLabel = 'Today';
  const effectiveDateFilter = dateFilter || 'today';
  if (effectiveDateFilter === 'custom') {
    selectedDateLabel = (customStart || customEnd) ? `${customStart || 'Start'} to ${customEnd || 'End'}` : 'Custom Range';
  } else {
    const found = DATE_FILTERS.find((df) => df.value === effectiveDateFilter);
    selectedDateLabel = found ? found.label : 'Today';
  }

  const daily = kpis?.dailyActivity || {
    calls: 0,
    followups: 0,
    demos: 0,
    demosScheduled: 0,
    walkins: 0,
    walkinsScheduled: 0,
    salesFollowups: 0,
    demosCompleted: 0,
    walkinsCompleted: 0,
    overdueFollowups: 0,
    won: 0,
    lost: 0,
    newLeads: 0,
  };

  const navigateToLeads = (params = {}) => {
    const query = new URLSearchParams(params).toString();
    navigate(query ? `/leads?${query}` : '/leads');
  };

  const handleOpenActivityModal = (metric, label, icon, color) => {
    setActivityModal({
      open: true,
      metric,
      label,
      icon,
      color,
    });
  };

  const dailyActivityItems = [
    {
      metric: 'calls',
      label: 'Calls',
      value: daily.calls ?? 0,
      icon: <PhoneInTalk sx={{ fontSize: 18 }} />,
      color: '#0284c7',
      bg: 'rgba(2, 132, 199, 0.08)',
      border: 'rgba(2, 132, 199, 0.22)',
      onClick: () => handleOpenActivityModal('calls', 'Calls', <PhoneInTalk sx={{ fontSize: 20 }} />, '#0284c7'),
    },
    {
      metric: 'followups',
      label: 'Follow-ups',
      value: daily.followups ?? 0,
      icon: <EventRepeat sx={{ fontSize: 18 }} />,
      color: '#2563eb',
      bg: 'rgba(37, 99, 235, 0.08)',
      border: 'rgba(37, 99, 235, 0.22)',
      onClick: () => handleOpenActivityModal('followups', 'Follow-ups', <EventRepeat sx={{ fontSize: 20 }} />, '#2563eb'),
    },
    {
      metric: 'demos',
      label: 'Demos',
      value: daily.demos ?? daily.demosScheduled ?? 0,
      icon: <OndemandVideo sx={{ fontSize: 18 }} />,
      color: '#8b5cf6',
      bg: 'rgba(139, 92, 246, 0.08)',
      border: 'rgba(139, 92, 246, 0.22)',
      onClick: () => handleOpenActivityModal('demos', 'Demos', <OndemandVideo sx={{ fontSize: 20 }} />, '#8b5cf6'),
    },
    {
      metric: 'demosCompleted',
      label: 'Demos Completed',
      value: daily.demosCompleted ?? 0,
      icon: <TaskAlt sx={{ fontSize: 18 }} />,
      color: '#059669',
      bg: 'rgba(5, 150, 105, 0.08)',
      border: 'rgba(5, 150, 105, 0.22)',
      onClick: () => handleOpenActivityModal('demosCompleted', 'Demos Completed', <TaskAlt sx={{ fontSize: 20 }} />, '#059669'),
    },
    {
      metric: 'walkinsCompleted',
      label: 'Walk-ins Completed',
      value: daily.walkinsCompleted ?? 0,
      icon: <CheckCircleOutline sx={{ fontSize: 18 }} />,
      color: '#10b981',
      bg: 'rgba(16, 185, 129, 0.08)',
      border: 'rgba(16, 185, 129, 0.22)',
      onClick: () => handleOpenActivityModal('walkinsCompleted', 'Walk-ins Completed', <CheckCircleOutline sx={{ fontSize: 20 }} />, '#10b981'),
    },
  ];


  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3, flexWrap: 'wrap', gap: 2 }}>
        <Typography variant="h4" fontWeight={700} sx={{ color: 'text.primary' }}>
          Admin Dashboard
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <Button
            id="admin-hospital-activities-btn"
            variant="contained"
            startIcon={<DirectionsWalk />}
            onClick={() => handleOpenActivityModal('demos', 'Hospital Activities (Demos)', <OndemandVideo sx={{ fontSize: 20 }} />, '#8b5cf6')}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              fontWeight: 600,
              boxShadow: 'none',
              bgcolor: 'primary.main',
              '&:hover': { bgcolor: 'primary.dark' }
            }}
          >
            Hospital Activities
          </Button>
          <Button
            variant="outlined"
            startIcon={<FileDownload sx={{ color: '#0284c7' }} />}
            onClick={() => setExportModalOpen(true)}
            sx={{
              borderRadius: 2,
              textTransform: 'none',
              borderColor: '#0284c7',
              color: '#0284c7',
              fontWeight: 600,
              '&:hover': {
                borderColor: '#0369a1',
                bgcolor: 'rgba(2, 132, 199, 0.05)',
              },
            }}
          >
            Export Raw Dump
          </Button>
          <Chip label={new Date().toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })} color="primary" variant="outlined" />
        </Box>

      </Box>

      {/* Export Raw Dump Modal */}
      <ExportRawDumpModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        currentFilters={{
          owner: filterAgentId,
          startDate: buildDateParams().startDate,
          endDate: buildDateParams().endDate,
        }}
        filterCount={[filterAgentId, dateFilter].filter(Boolean).length}
      />

      {/* Activity Details Modal */}
      <DashboardActivityModal
        open={activityModal.open}
        onClose={() => {
          setActivityModal((prev) => ({ ...prev, open: false }));
          fetchDashboard();
          fetchAgents();
          fetchRecentLeads();
        }}
        metric={activityModal.metric}
        metricLabel={activityModal.label}
        icon={activityModal.icon}
        color={activityModal.color}
        dateParams={buildDateParams()}
        dateFilter={dateFilter}
        singleDate={singleDate}
        selectedMonth={selectedMonth}
        customStart={customStart}
        customEnd={customEnd}
        filterAgentId={filterAgentId}
        selectedAgentName={selectedAgentName}
        selectedDateLabel={selectedDateLabel}
      />

      {/* Lead Category Hospital Listing Modal (Total Leads, Hot, Warm, Cold) */}
      <LeadCategoryListingModal
        open={categoryModal.open}
        onClose={handleCloseCategoryModal}
        category={categoryModal.category}
        onSelectCategory={handleSelectModalCategory}
        filterAgentId={filterAgentId}
        counts={{
          totalLeads: kpis?.totalLeads ?? 0,
          hotLeads: kpis?.hotLeads ?? 0,
          warmLeads: kpis?.warmLeads ?? 0,
          coldLeads: kpis?.coldLeads ?? 0,
        }}
      />

      {/* Upper Search & Quick Actions Toolbar (Parity with Calling Agent Dashboard) */}
      <Paper
        elevation={0}
        sx={{
          p: 2.5,
          mb: 3,
          borderRadius: 3,
          border: '1px solid',
          borderColor: 'divider',
          bgcolor: 'background.paper',
          position: 'relative',
          boxShadow: '0 4px 20px rgba(0,0,0,0.04)',
          '&::before': {
            content: '""',
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            height: 4,
            bgcolor: 'primary.main',
            borderTopLeftRadius: 12,
            borderTopRightRadius: 12,
          },
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 2,
          }}
        >
          {/* Left & Center: Create Lead and Hospital Search */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              flexWrap: 'wrap',
              flex: { xs: '1 1 100%', md: '0 1 auto' },
            }}
          >
            {/* Create Lead Button */}
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={() => navigate('/leads/create')}
              sx={{
                borderRadius: 2,
                px: 2.5,
                py: 0.95,
                fontWeight: 700,
                fontSize: '0.9rem',
                textTransform: 'none',
                bgcolor: '#ea580c',
                whiteSpace: 'nowrap',
                boxShadow: '0 4px 14px rgba(234, 88, 12, 0.28)',
                '&:hover': {
                  bgcolor: '#c2410c',
                  boxShadow: '0 6px 18px rgba(234, 88, 12, 0.38)',
                },
              }}
            >
              Create Lead
            </Button>

            {/* Hospital Search with Live Dynamic Suggestions */}
            <ClickAwayListener onClickAway={() => setSearchFocused(false)}>
              <Box sx={{ position: 'relative' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <TextField
                    size="small"
                    placeholder="Search hospital, contact or phone..."
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setSearchAnchorEl(e.currentTarget);
                      setSearchFocused(true);
                    }}
                    onFocus={(e) => {
                      setSearchAnchorEl(e.currentTarget);
                      setSearchFocused(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleExecuteSearch();
                      } else if (e.key === 'Escape') {
                        setSearchFocused(false);
                      }
                    }}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon sx={{ color: '#ea580c', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                      endAdornment: (
                        <InputAdornment position="end">
                          {searchLoading && <CircularProgress size={16} sx={{ color: '#ea580c', mr: 0.5 }} />}
                          {search ? (
                            <IconButton size="small" onClick={handleClearSearch} edge="end">
                              <Clear fontSize="small" />
                            </IconButton>
                          ) : null}
                        </InputAdornment>
                      ),
                    }}
                    sx={{
                      width: { xs: 220, sm: 280, md: 320, lg: 360 },
                      '& .MuiOutlinedInput-root': {
                        borderRadius: 2,
                        bgcolor: '#f8fafc',
                        fontSize: '0.875rem',
                      },
                    }}
                  />

                  <Button
                    variant="outlined"
                    startIcon={<SearchIcon sx={{ fontSize: 16 }} />}
                    onClick={handleExecuteSearch}
                    sx={{
                      borderRadius: 2,
                      px: 1.8,
                      py: 0.85,
                      textTransform: 'none',
                      fontWeight: 600,
                      fontSize: '0.85rem',
                      borderColor: '#cbd5e1',
                      color: '#475569',
                      bgcolor: '#ffffff',
                      whiteSpace: 'nowrap',
                      '&:hover': {
                        borderColor: '#ea580c',
                        color: '#ea580c',
                        bgcolor: 'rgba(234, 88, 12, 0.04)',
                      },
                    }}
                  >
                    Search
                  </Button>
                </Box>

                {/* Live Suggestions Dropdown */}
                <Popper
                  open={Boolean(searchFocused && search.trim() && searchAnchorEl)}
                  anchorEl={searchAnchorEl}
                  placement="bottom-start"
                  style={{ width: searchAnchorEl ? Math.max(searchAnchorEl.clientWidth, 380) : 380, zIndex: 1300 }}
                >
                  <Paper
                    elevation={6}
                    sx={{
                      mt: 1,
                      borderRadius: 2.5,
                      border: '1px solid #e2e8f0',
                      bgcolor: '#ffffff',
                      boxShadow: '0 12px 32px rgba(15, 23, 42, 0.15)',
                      maxHeight: 380,
                      overflowY: 'auto',
                    }}
                  >
                    {searchLoading && searchSuggestions.length === 0 ? (
                      <Box sx={{ p: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1.5 }}>
                        <CircularProgress size={18} sx={{ color: '#ea580c' }} />
                        <Typography variant="body2" sx={{ color: '#64748b', fontSize: '0.875rem' }}>
                          Searching hospitals...
                        </Typography>
                      </Box>
                    ) : searchError ? (
                      <Box sx={{ p: 2, textAlign: 'center' }}>
                        <Typography variant="body2" color="error" sx={{ fontSize: '0.875rem' }}>
                          {searchError}
                        </Typography>
                      </Box>
                    ) : searchSuggestions.length === 0 ? (
                      <Box sx={{ p: 2.5, textAlign: 'center' }}>
                        <Typography variant="body2" sx={{ color: '#64748b', fontSize: '0.875rem', fontWeight: 600 }}>
                          No matching hospitals found for &quot;{search}&quot;
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#94a3b8', display: 'block', mt: 0.5 }}>
                          Try searching by hospital name, contact person, or phone number.
                        </Typography>
                      </Box>
                    ) : (
                      <List disablePadding>
                        <Box sx={{ px: 2, py: 0.75, bgcolor: '#f8fafc', borderBottom: '1px solid #f1f5f9', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Typography variant="caption" fontWeight={700} sx={{ color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            Matching Hospitals ({searchSuggestions.length})
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.7rem' }}>
                            Click to view details
                          </Typography>
                        </Box>
                        {searchSuggestions.map((lead) => {
                          const contact = lead.primaryContact || (lead.contacts && lead.contacts[0]) || {};
                          const contactName = contact.name || lead.contactPersonName || '—';
                          const contactPhone = contact.phone || lead.phone || '—';
                          const leadIdText = lead.leadNumber ? `#${lead.leadNumber}` : `#${lead._id.slice(-5)}`;
                          const temp = (lead.leadTemperature || lead.temperature || '').toLowerCase();
                          const ownerName = lead.currentOwner ? (lead.currentOwner.fullName || lead.currentOwner.username) : 'Unassigned';

                          return (
                            <ListItemButton
                              key={lead._id}
                              onClick={() => handleSelectSuggestion(lead)}
                              sx={{
                                px: 2,
                                py: 1.25,
                                borderBottom: '1px solid #f1f5f9',
                                '&:hover': { bgcolor: 'rgba(234, 88, 12, 0.05)' },
                              }}
                            >
                              <ListItemIcon sx={{ minWidth: 34 }}>
                                <BusinessIcon sx={{ color: '#ea580c', fontSize: 20 }} />
                              </ListItemIcon>
                              <ListItemText
                                primary={
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                    <Typography variant="body2" fontWeight={700} sx={{ color: '#0f172a' }}>
                                      {lead.organizationName}
                                    </Typography>
                                    <Chip
                                      label={leadIdText}
                                      size="small"
                                      sx={{ height: 20, fontSize: '0.72rem', fontWeight: 600, bgcolor: '#f1f5f9', color: '#475569' }}
                                    />
                                    {temp === 'hot' && (
                                      <Chip label="🔥 Hot" size="small" sx={{ height: 20, fontSize: '0.72rem', fontWeight: 700, bgcolor: 'rgba(239, 68, 68, 0.1)', color: '#dc2626' }} />
                                    )}
                                    {temp === 'warm' && (
                                      <Chip label="🟠 Warm" size="small" sx={{ height: 20, fontSize: '0.72rem', fontWeight: 700, bgcolor: 'rgba(234, 88, 12, 0.1)', color: '#c2410c' }} />
                                    )}
                                    {temp === 'cold' && (
                                      <Chip label="❄️ Cold" size="small" sx={{ height: 20, fontSize: '0.72rem', fontWeight: 700, bgcolor: 'rgba(2, 132, 199, 0.1)', color: '#0284c7' }} />
                                    )}
                                  </Box>
                                }
                                secondary={
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 0.5, flexWrap: 'wrap' }}>
                                    <Typography variant="caption" sx={{ color: '#64748b' }}>
                                      Contact: <strong>{contactName}</strong>
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#64748b' }}>
                                      Phone: <strong>{contactPhone}</strong>
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: '#7c3aed', fontWeight: 600 }}>
                                      • Owner: {ownerName}
                                    </Typography>
                                    {lead.latestDisposition && (
                                      <Typography variant="caption" sx={{ color: '#0284c7', fontWeight: 600 }}>
                                        • {lead.latestDisposition}
                                      </Typography>
                                    )}
                                  </Box>
                                }
                              />
                            </ListItemButton>
                          );
                        })}
                      </List>
                    )}
                  </Paper>
                </Popper>
              </Box>
            </ClickAwayListener>
          </Box>

          {/* Right-Side Classification Summary Cards */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              flexWrap: 'wrap',
              justifyContent: { xs: 'flex-start', md: 'flex-end' },
            }}
          >
            <Paper
              elevation={0}
              onClick={() => handleOpenCategoryModal('all')}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                px: 1.75,
                py: 0.85,
                borderRadius: 2,
                cursor: 'pointer',
                bgcolor: 'rgba(234, 88, 12, 0.08)',
                border: '1px solid rgba(234, 88, 12, 0.25)',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: 'rgba(234, 88, 12, 0.14)',
                  borderColor: '#ea580c',
                  transform: 'translateY(-1px)',
                },
              }}
            >
              <BusinessIcon sx={{ fontSize: 18, color: '#ea580c' }} />
              <Box>
                <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.72rem', display: 'block', lineHeight: 1 }}>
                  Total Leads
                </Typography>
                <Typography variant="body2" fontWeight={800} sx={{ color: '#ea580c', lineHeight: 1.2 }}>
                  {kpis?.totalLeads ?? 0}
                </Typography>
              </Box>
            </Paper>

            <Paper
              elevation={0}
              onClick={() => handleOpenCategoryModal('hot')}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                px: 1.75,
                py: 0.85,
                borderRadius: 2,
                cursor: 'pointer',
                bgcolor: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: 'rgba(239, 68, 68, 0.14)',
                  borderColor: '#dc2626',
                  transform: 'translateY(-1px)',
                },
              }}
            >
              <Whatshot sx={{ fontSize: 18, color: '#dc2626' }} />
              <Box>
                <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.72rem', display: 'block', lineHeight: 1 }}>
                  Hot Leads
                </Typography>
                <Typography variant="body2" fontWeight={800} sx={{ color: '#dc2626', lineHeight: 1.2 }}>
                  {kpis?.hotLeads ?? 0}
                </Typography>
              </Box>
            </Paper>

            <Paper
              elevation={0}
              onClick={() => handleOpenCategoryModal('warm')}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                px: 1.75,
                py: 0.85,
                borderRadius: 2,
                cursor: 'pointer',
                bgcolor: 'rgba(234, 88, 12, 0.08)',
                border: '1px solid rgba(234, 88, 12, 0.25)',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: 'rgba(234, 88, 12, 0.14)',
                  borderColor: '#c2410c',
                  transform: 'translateY(-1px)',
                },
              }}
            >
              <Typography sx={{ fontSize: 15, lineHeight: 1 }}>🟠</Typography>
              <Box>
                <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.72rem', display: 'block', lineHeight: 1 }}>
                  Warm Leads
                </Typography>
                <Typography variant="body2" fontWeight={800} sx={{ color: '#c2410c', lineHeight: 1.2 }}>
                  {kpis?.warmLeads ?? 0}
                </Typography>
              </Box>
            </Paper>

            <Paper
              elevation={0}
              onClick={() => handleOpenCategoryModal('cold')}
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                px: 1.75,
                py: 0.85,
                borderRadius: 2,
                cursor: 'pointer',
                bgcolor: 'rgba(2, 132, 199, 0.08)',
                border: '1px solid rgba(2, 132, 199, 0.25)',
                transition: 'all 0.15s ease',
                '&:hover': {
                  bgcolor: 'rgba(2, 132, 199, 0.14)',
                  borderColor: '#0284c7',
                  transform: 'translateY(-1px)',
                },
              }}
            >
              <AcUnit sx={{ fontSize: 18, color: '#0284c7' }} />
              <Box>
                <Typography variant="caption" sx={{ color: '#64748b', fontSize: '0.72rem', display: 'block', lineHeight: 1 }}>
                  Cold Leads
                </Typography>
                <Typography variant="body2" fontWeight={800} sx={{ color: '#0284c7', lineHeight: 1.2 }}>
                  {kpis?.coldLeads ?? 0}
                </Typography>
              </Box>
            </Paper>
          </Box>
        </Box>

        {/* Row 2: Integrated Filters & Controls */}
        <Divider sx={{ my: 2, borderColor: '#f1f5f9' }} />
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1.5,
          }}
        >
          {/* Left: Disposition & Follow-up Status Filters */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
            <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 190 } }}>
              <InputLabel id="upper-disposition-label" sx={{ fontSize: '0.85rem' }}>Latest Disposition</InputLabel>
              <Select
                labelId="upper-disposition-label"
                value={dispositionFilter}
                label="Latest Disposition"
                onChange={(e) => {
                  setDispositionFilter(e.target.value);
                  setLeadPage(1);
                }}
                sx={{ borderRadius: 2, bgcolor: '#f8fafc', fontSize: '0.85rem' }}
              >
                <MenuItem value="">All Dispositions</MenuItem>
                {CALL_DISPOSITIONS.map((d) => (
                  <MenuItem key={d} value={d} sx={{ fontSize: '0.85rem' }}>{d}</MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 180 } }}>
              <InputLabel id="upper-followup-label" sx={{ fontSize: '0.85rem' }}>Follow-up Status</InputLabel>
              <Select
                labelId="upper-followup-label"
                value={followUpFilter}
                label="Follow-up Status"
                onChange={(e) => {
                  setFollowUpFilter(e.target.value);
                  setLeadPage(1);
                }}
                sx={{ borderRadius: 2, bgcolor: '#f8fafc', fontSize: '0.85rem' }}
              >
                <MenuItem value="">All Follow-ups</MenuItem>
                <MenuItem value="today" sx={{ fontSize: '0.85rem' }}>Due Today</MenuItem>
                <MenuItem value="upcoming" sx={{ fontSize: '0.85rem' }}>Upcoming</MenuItem>
                <MenuItem value="overdue" sx={{ fontSize: '0.85rem' }}>Overdue</MenuItem>
                <MenuItem value="completed" sx={{ fontSize: '0.85rem' }}>Completed</MenuItem>
                <MenuItem value="none" sx={{ fontSize: '0.85rem' }}>No Follow-up</MenuItem>
              </Select>
            </FormControl>

            {(search || appliedSearch || dispositionFilter || followUpFilter) && (
              <Button
                size="small"
                variant="outlined"
                color="inherit"
                onClick={handleClearAllFilters}
                startIcon={<Clear fontSize="small" />}
                sx={{
                  borderRadius: 2,
                  textTransform: 'none',
                  color: '#64748b',
                  borderColor: '#cbd5e1',
                  py: 0.75,
                  px: 1.5,
                  fontSize: '0.85rem',
                  '&:hover': {
                    borderColor: '#94a3b8',
                    bgcolor: 'rgba(100, 116, 139, 0.04)',
                  },
                }}
              >
                Clear Filters
              </Button>
            )}
          </Box>

          {/* Right: Refresh & Transfer History Controls */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<RefreshIcon sx={{ fontSize: 18 }} />}
              onClick={handleRefresh}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                color: '#475569',
                borderColor: '#cbd5e1',
                bgcolor: '#ffffff',
                fontSize: '0.85rem',
                '&:hover': { borderColor: '#ea580c', color: '#ea580c', bgcolor: 'rgba(234, 88, 12, 0.04)' },
              }}
            >
              Refresh
            </Button>
            <Button
              size="small"
              variant="outlined"
              startIcon={<SwapHoriz sx={{ fontSize: 18 }} />}
              onClick={() => navigate('/transfer-requests')}
              sx={{
                borderRadius: 2,
                textTransform: 'none',
                color: '#475569',
                borderColor: '#cbd5e1',
                bgcolor: '#ffffff',
                fontSize: '0.85rem',
                '&:hover': { borderColor: '#ea580c', color: '#ea580c', bgcolor: 'rgba(234, 88, 12, 0.04)' },
              }}
            >
              Transfer History
            </Button>
          </Box>
        </Box>
      </Paper>


      {/* Filter & Daily Activity Area */}
      <Paper elevation={0} sx={{ 
        p: 2.5, 
        mb: 3, 
        borderRadius: 2.5, 
        border: '1px solid', 
        borderColor: 'divider',
        bgcolor: 'background.paper',
        boxShadow: '0 2px 10px rgba(0,0,0,0.03)'
      }}>
        {/* Filters Controls Row */}
        <Grid container spacing={1.5} alignItems="center" sx={{ mb: 2 }}>
          <Grid item xs={12} sm={6} md={3.5}>
            <FormControl fullWidth size="small">
              <InputLabel id="agent-filter-label">Agent</InputLabel>
              <Select 
                labelId="agent-filter-label"
                id="agent-filter-select"
                value={filterAgentId} 
                label="Agent" 
                onChange={(e) => setFilterAgentId(e.target.value)} 
                sx={{ borderRadius: 2 }}
              >
                <MenuItem value="">All Agents</MenuItem>
                {agents.map((a) => (
                  <MenuItem key={a._id} value={a._id}>{a.fullName || a.username}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={6} sm={4} md={2.5}>
            <FormControl fullWidth size="small">
              <InputLabel id="date-filter-label">Date Filter</InputLabel>
              <Select 
                labelId="date-filter-label"
                id="date-filter-select"
                value={dateFilter || 'today'} 
                label="Date Filter" 
                onChange={(e) => setDateFilter(e.target.value)} 
                sx={{ borderRadius: 2 }}
              >
                {DATE_FILTERS.map((df) => (
                  <MenuItem key={df.value} value={df.value}>{df.label}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          {dateFilter === 'custom' && (
            <>
              <Grid item xs={6} sm={4} md={2}>
                <CalendarDatePicker fullWidth size="small" label="From" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
              </Grid>
              <Grid item xs={6} sm={4} md={2}>
                <CalendarDatePicker fullWidth size="small" label="To" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
              </Grid>
            </>
          )}
          {(filterAgentId || (dateFilter && dateFilter !== 'today')) && (
            <Grid item xs={6} sm={2} md={1}>
              <Button 
                variant="outlined" 
                size="small" 
                onClick={() => { setFilterAgentId(''); setDateFilter('today'); setCustomStart(''); setCustomEnd(''); }} 
                fullWidth 
                sx={{ borderRadius: 2, textTransform: 'none', py: 0.75, color: 'text.secondary', borderColor: 'divider' }}
              >
                Reset
              </Button>
            </Grid>
          )}
        </Grid>

        <Divider sx={{ my: 1.5, borderColor: 'divider' }} />

        {/* Status / Daily Activity Section Header */}
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <AssessmentOutlined sx={{ fontSize: 20, color: 'primary.main' }} />
            <Typography variant="subtitle2" fontWeight={700} sx={{ color: 'text.primary', letterSpacing: 0.3 }}>
              Daily Activity Status
            </Typography>
            <Chip 
              label={`${selectedAgentName} • ${selectedDateLabel}`} 
              size="small" 
              sx={{ 
                height: 22, 
                fontSize: '0.75rem', 
                fontWeight: 600, 
                bgcolor: 'action.hover', 
                color: 'text.secondary' 
              }} 
            />
          </Box>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.72rem' }}>
            Workload & activity breakdown for selected date & agent
          </Typography>
        </Box>

        {/* 10 Metric Dynamic Activity Cards */}
        <Grid container spacing={1.2}>
          {dailyActivityItems.map((item, idx) => (
            <Grid item xs={12} sm={6} md={2.4} key={item.metric || idx}>
              <Paper
                elevation={0}
                id={`activity-card-${item.metric || idx}`}
                data-testid={`activity-card-${item.metric || idx}`}
                onClick={item.onClick}
                sx={{
                  p: 1.25,
                  borderRadius: 2,
                  bgcolor: item.bg,
                  border: '1px solid',
                  borderColor: item.border,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: item.onClick ? 'pointer' : 'default',
                  transition: 'all 0.2s ease-in-out',
                  '&:hover': {
                    transform: item.onClick ? 'translateY(-2px)' : 'none',
                    boxShadow: item.onClick ? `0 4px 12px ${item.color}20` : 'none',
                    borderColor: item.onClick ? item.color : item.border,
                  }
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, flex: 1 }}>
                  <Box sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: item.color,
                    flexShrink: 0
                  }}>
                    {item.icon}
                  </Box>
                  <Typography 
                    variant="caption" 
                    noWrap
                    title={item.label}
                    sx={{ 
                      fontWeight: 600, 
                      color: 'text.primary', 
                      fontSize: '0.75rem',
                      lineHeight: 1.2
                    }}
                  >
                    {item.label}
                  </Typography>
                </Box>
                {loading ? (
                  <Skeleton width={24} height={24} sx={{ ml: 1, flexShrink: 0 }} />
                ) : (
                  <Typography 
                    variant="body2" 
                    fontWeight={800} 
                    sx={{ 
                      color: item.color, 
                      fontSize: '0.95rem',
                      ml: 1,
                      flexShrink: 0,
                      minWidth: 20,
                      textAlign: 'right'
                    }}
                  >
                    {item.value}
                  </Typography>
                )}
              </Paper>
            </Grid>
          ))}
        </Grid>
      </Paper>

      {/* Summary Section — Total Leads and Temperature Summary Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Paper
            elevation={0}
            onClick={() => handleOpenCategoryModal('all')}
            sx={{
              p: 2.25,
              borderRadius: 3,
              border: '1px solid',
              borderColor: 'rgba(234, 88, 12, 0.25)',
              bgcolor: '#ffffff',
              cursor: 'pointer',
              transition: 'all 0.2s ease-in-out',
              boxShadow: '0 2px 10px rgba(234, 88, 12, 0.05)',
              '&:hover': {
                transform: 'translateY(-2px)',
                boxShadow: '0 8px 24px rgba(234, 88, 12, 0.16)',
                borderColor: '#ea580c',
              },
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="body2" sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.875rem', mb: 0.5 }}>
                  Total Leads
                </Typography>
                {loading ? (
                  <Skeleton width={70} height={42} />
                ) : (
                  <Typography variant="h4" fontWeight={800} sx={{ color: '#ea580c', lineHeight: 1.1 }}>
                    {kpis?.totalLeads ?? 0}
                  </Typography>
                )}
                <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.75rem', display: 'block', mt: 0.5 }}>
                  All accessible leads
                </Typography>
              </Box>
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'rgba(234, 88, 12, 0.1)', color: '#ea580c', flexShrink: 0 }}>
                <Business sx={{ fontSize: 26 }} />
              </Box>
            </Box>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Paper
            elevation={0}
            onClick={() => handleOpenCategoryModal('hot')}
            sx={{
              p: 2.25,
              borderRadius: 3,
              border: '1px solid',
              borderColor: 'rgba(239, 68, 68, 0.25)',
              bgcolor: '#ffffff',
              cursor: 'pointer',
              transition: 'all 0.2s ease-in-out',
              boxShadow: '0 2px 10px rgba(239, 68, 68, 0.05)',
              '&:hover': {
                transform: 'translateY(-2px)',
                boxShadow: '0 8px 24px rgba(239, 68, 68, 0.16)',
                borderColor: '#dc2626',
              },
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="body2" sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.875rem', mb: 0.5 }}>
                  🔥 Hot Leads
                </Typography>
                {loading ? (
                  <Skeleton width={70} height={42} />
                ) : (
                  <Typography variant="h4" fontWeight={800} sx={{ color: '#dc2626', lineHeight: 1.1 }}>
                    {kpis?.hotLeads ?? 0}
                  </Typography>
                )}
                <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.75rem', display: 'block', mt: 0.5 }}>
                  High purchase intent
                </Typography>
              </Box>
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'rgba(239, 68, 68, 0.1)', color: '#dc2626', flexShrink: 0 }}>
                <Whatshot sx={{ fontSize: 26 }} />
              </Box>
            </Box>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Paper
            elevation={0}
            onClick={() => handleOpenCategoryModal('warm')}
            sx={{
              p: 2.25,
              borderRadius: 3,
              border: '1px solid',
              borderColor: 'rgba(234, 88, 12, 0.25)',
              bgcolor: '#ffffff',
              cursor: 'pointer',
              transition: 'all 0.2s ease-in-out',
              boxShadow: '0 2px 10px rgba(234, 88, 12, 0.05)',
              '&:hover': {
                transform: 'translateY(-2px)',
                boxShadow: '0 8px 24px rgba(234, 88, 12, 0.16)',
                borderColor: '#c2410c',
              },
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="body2" sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.875rem', mb: 0.5 }}>
                  🟠 Warm Leads
                </Typography>
                {loading ? (
                  <Skeleton width={70} height={42} />
                ) : (
                  <Typography variant="h4" fontWeight={800} sx={{ color: '#c2410c', lineHeight: 1.1 }}>
                    {kpis?.warmLeads ?? 0}
                  </Typography>
                )}
                <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.75rem', display: 'block', mt: 0.5 }}>
                  Engaged / Follow-up
                </Typography>
              </Box>
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'rgba(234, 88, 12, 0.1)', color: '#c2410c', flexShrink: 0 }}>
                <Typography sx={{ fontSize: 22, lineHeight: 1 }}>🟠</Typography>
              </Box>
            </Box>
          </Paper>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Paper
            elevation={0}
            onClick={() => handleOpenCategoryModal('cold')}
            sx={{
              p: 2.25,
              borderRadius: 3,
              border: '1px solid',
              borderColor: 'rgba(2, 132, 199, 0.25)',
              bgcolor: '#ffffff',
              cursor: 'pointer',
              transition: 'all 0.2s ease-in-out',
              boxShadow: '0 2px 10px rgba(2, 132, 199, 0.05)',
              '&:hover': {
                transform: 'translateY(-2px)',
                boxShadow: '0 8px 24px rgba(2, 132, 199, 0.16)',
                borderColor: '#0284c7',
              },
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="body2" sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.875rem', mb: 0.5 }}>
                  ❄️ Cold Leads
                </Typography>
                {loading ? (
                  <Skeleton width={70} height={42} />
                ) : (
                  <Typography variant="h4" fontWeight={800} sx={{ color: '#0284c7', lineHeight: 1.1 }}>
                    {kpis?.coldLeads ?? 0}
                  </Typography>
                )}
                <Typography variant="caption" sx={{ color: '#94a3b8', fontSize: '0.75rem', display: 'block', mt: 0.5 }}>
                  Low engagement
                </Typography>
              </Box>
              <Box sx={{ width: 48, height: 48, borderRadius: 2.5, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'rgba(2, 132, 199, 0.1)', color: '#0284c7', flexShrink: 0 }}>
                <AcUnit sx={{ fontSize: 26 }} />
              </Box>
            </Box>
          </Paper>
        </Grid>
      </Grid>

      {/* Agent Performance */}
      <Paper elevation={0} sx={{ 
        p: 3, 
        mb: 3, 
        borderRadius: 3, 
        border: '1px solid', 
        borderColor: 'divider',
        bgcolor: 'background.paper'
      }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2.5 }}>
          <Typography variant="h6" fontWeight={700}>Agent Performance</Typography>
        </Box>
        <AgentPerformanceTable agents={displayedAgents} allAgents={agents} loading={agentsLoading} />
      </Paper>

      {/* Hospitals / Leads Table Section */}
      <Paper
        id="admin-leads-module-container"
        elevation={0}
        sx={{ 
          p: 3, 
          borderRadius: 3, 
          border: '1px solid', 
          borderColor: 'divider',
          bgcolor: 'background.paper'
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, flexWrap: 'wrap', gap: 1 }}>
          <Box>
            <Typography variant="h6" fontWeight={700}>
              {appliedSearch || dispositionFilter || followUpFilter
                ? `Search & Filter Results (${leadTotalCount} ${leadTotalCount === 1 ? 'hospital found' : 'hospitals found'})`
                : `Hospitals & Leads (${leadTotalCount} total)`}
            </Typography>
            {(appliedSearch || dispositionFilter || followUpFilter) && (
              <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}>
                Filtered by:{' '}
                {[
                  appliedSearch && `Search: "${appliedSearch}"`,
                  dispositionFilter && `Disposition: ${dispositionFilter}`,
                  followUpFilter && `Follow-up: ${followUpFilter}`,
                ].filter(Boolean).join(' • ')}
              </Typography>
            )}
          </Box>
          <Button 
            size="small" 
            variant="contained" 
            onClick={() => navigate('/leads')} 
            sx={{ 
              textTransform: 'none',
              borderRadius: 2,
              boxShadow: '0 2px 8px rgba(234, 88, 12, 0.25)',
              '&:hover': {
                boxShadow: '0 4px 12px rgba(234, 88, 12, 0.35)'
              }
            }}
          >
            Open Full Leads List
          </Button>
        </Box>

        {/* Filter buttons above Leads table (active when no custom search/upper filter is overriding) */}
        <Box sx={{ display: 'flex', gap: 1, mb: 2.5, flexWrap: 'wrap' }}>
          {ACTIVE_LEAD_TABS.map((tab) => {
            const isSelected = activeLeadTab === tab.id && !appliedSearch && !dispositionFilter && !followUpFilter;
            return (
              <Button
                key={tab.id}
                size="small"
                variant={isSelected ? 'contained' : 'outlined'}
                onClick={() => {
                  setActiveLeadTab(tab.id);
                  setAppliedSearch('');
                  setSearch('');
                  setDispositionFilter('');
                  setFollowUpFilter('');
                  setLeadPage(1);
                }}
                sx={{
                  textTransform: 'none',
                  borderRadius: 2,
                  fontSize: 12,
                  fontWeight: isSelected ? 700 : 500,
                  px: 2,
                  py: 0.5,
                  minWidth: 'auto',
                  ...(isSelected
                    ? {
                        bgcolor: 'primary.main',
                        color: '#ffffff',
                        boxShadow: '0 2px 8px rgba(234, 88, 12, 0.25)',
                        '&:hover': {
                          bgcolor: 'primary.dark',
                        },
                      }
                    : {
                        borderColor: 'divider',
                        color: 'text.secondary',
                        bgcolor: 'transparent',
                        '&:hover': {
                          bgcolor: 'rgba(234, 88, 12, 0.06)',
                          borderColor: 'primary.main',
                          color: 'primary.main',
                        },
                      }),
                }}
              >
                {tab.label}
              </Button>
            );
          })}
        </Box>

        <LeadTable
          leads={adminLeads}
          loading={adminLeadsLoading}
          onLeadDeleted={() => {
            fetchAdminLeads();
            fetchDashboard();
          }}
        />

        {/* Lead Table Pagination */}
        {leadTotalPages > 1 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', mt: 3, pt: 2, borderTop: '1px solid #f1f5f9' }}>
            <Pagination
              count={leadTotalPages}
              page={leadPage}
              onChange={(e, val) => setLeadPage(val)}
              color="primary"
              shape="rounded"
              showFirstButton
              showLastButton
            />
          </Box>
        )}
      </Paper>
    </Box>
  );
}
