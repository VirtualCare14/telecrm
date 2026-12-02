const mongoose = require('mongoose');
const Lead = require('../models/Lead');
const Demo = require('../models/Demo');
const LeadActivity = require('../models/LeadActivity');

const User = require('../models/User');
const { resolveHospitalMapsLocation, generateDemoWhatsAppMessage } = require('../utils/whatsappHelper');

function getScheduledDateTime(dateInput, timeInput) {
  const d = new Date(dateInput);
  let year = d.getFullYear();
  let month = d.getMonth();
  let date = d.getDate();
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dateInput)) {
    const parts = dateInput.substring(0, 10).split('-').map(Number);
    year = parts[0];
    month = parts[1] - 1;
    date = parts[2];
  }
  let hours = 0;
  let minutes = 0;
  if (timeInput && typeof timeInput === 'string') {
    const [h, m] = timeInput.split(':').map(Number);
    if (!isNaN(h)) hours = h;
    if (!isNaN(m)) minutes = m;
  }
  return new Date(year, month, date, hours, minutes, 0, 0);
}

exports.createDemo = async (req, res, next) => {
  const session = await mongoose.startSession();
  let useTransaction = false;
  try {
    session.startTransaction();
    useTransaction = true;
  } catch (_) {
    useTransaction = false;
  }

  const abortSafely = async () => {
    if (useTransaction) {
      try {
        await session.abortTransaction();
      } catch (_) {}
    }
    try {
      session.endSession();
    } catch (_) {}
  };

  try {
    const leadId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(leadId)) {
      await abortSafely();
      return res.status(400).json({ message: 'Invalid lead ID' });
    }

    const { demoDate, demoTime, remarks = '', salesAgent: targetSalesAgent, salesAgentId, googleMapsUrl: bodyMapsUrl } = req.body;

    if (!demoDate) {
      await abortSafely();
      return res.status(400).json({ message: 'Demo date is required' });
    }
    const demoDateVal = new Date(demoDate);
    if (isNaN(demoDateVal.getTime())) {
      await abortSafely();
      return res.status(400).json({ message: 'Invalid demo date format' });
    }
    if (!demoTime || !String(demoTime).trim()) {
      await abortSafely();
      return res.status(400).json({ message: 'Demo time is required' });
    }

    const rawTargetAgent = targetSalesAgent || salesAgentId;
    const extractedAgentId = rawTargetAgent && typeof rawTargetAgent === 'object'
      ? (rawTargetAgent._id || rawTargetAgent.id)
      : rawTargetAgent;
    const assignedSalesAgentId = extractedAgentId || req.userId;

    if (!mongoose.Types.ObjectId.isValid(assignedSalesAgentId)) {
      await abortSafely();
      return res.status(400).json({ message: 'Invalid Assigned Sales Agent selected' });
    }

    const leadQuery = Lead.findById(leadId).populate('primaryContact');
    const lead = useTransaction ? await leadQuery.session(session) : await leadQuery;
    if (!lead) {
      await abortSafely();
      return res.status(404).json({ message: 'Lead not found' });
    }

    // Authorization: Admin, Lead Owner, or Calling/Sales Agent
    const isAdmin = req.userRole === 'ADMIN' || req.user?.role?.toUpperCase() === 'ADMIN' || (req.agentRole && req.agentRole.toLowerCase() === 'admin');
    const isOwner = lead.currentOwner?.toString() === req.userId;
    const isAgent = req.userRole === 'AGENT' || req.user?.role?.toUpperCase() === 'AGENT';
    if (!isAdmin && !isOwner && !isAgent) {
      await abortSafely();
      return res.status(403).json({ message: 'Forbidden: You do not have permission to schedule demos for this lead' });
    }

    let salesAgentName = req.user?.fullName || req.user?.username || 'Sales Agent';
    if (assignedSalesAgentId.toString() !== req.userId.toString()) {
      const agentQuery = User.findById(assignedSalesAgentId);
      const agentUser = useTransaction ? await agentQuery.session(session) : await agentQuery;
      if (!agentUser) {
        await abortSafely();
        return res.status(404).json({ message: 'Assigned Sales Agent not found' });
      }
      salesAgentName = agentUser.fullName || agentUser.username || 'Sales Agent';
    }

    const assignedByName = req.user?.fullName || req.user?.username || 'Calling Agent';
    const demoStatus = 'Planned';
    const demoRemarks = (remarks || '').trim();

    // Resolve hospital Google Maps location (valid user-provided URL > verified coords > complete address > unavailable)
    const validBodyMapsUrl =
      typeof bodyMapsUrl === 'string' && /^https?:\/\//i.test(bodyMapsUrl.trim())
        ? bodyMapsUrl.trim()
        : null;
    const mapLocation = resolveHospitalMapsLocation(lead);
    const googleMapsUrl = validBodyMapsUrl || (mapLocation.isAvailable ? mapLocation.url : null);

    const demoPayload = {
      lead: leadId,
      salesAgent: assignedSalesAgentId,
      assignedBy: req.userId,
      updatedBy: req.userId,
      demoDate: demoDateVal,
      demoTime: String(demoTime).trim(),
      status: demoStatus,
      remarks: demoRemarks,
      googleMapsUrl,
    };

    const createdDemos = useTransaction
      ? await Demo.create([demoPayload], { session })
      : [await Demo.create(demoPayload)];

    const demoDoc = createdDemos[0];

    // Update latestDemo on Lead document
    lead.latestDemo = {
      demoId: demoDoc._id,
      demoDate: demoDateVal,
      demoTime: String(demoTime).trim(),
      status: demoStatus,
      remarks: demoRemarks,
      salesAgent: assignedSalesAgentId,
      salesAgentName,
      assignedBy: req.userId,
      assignedByName,
      updatedBy: req.userId,
      updatedByName: assignedByName,
      googleMapsUrl,
      scheduledAt: new Date(),
      updatedAt: new Date(),
    };
    lead.updatedBy = req.userId;
    lead.updatedByName = assignedByName;
    if (useTransaction) {
      await lead.save({ session });
    } else {
      await lead.save();
    }

    // Activity log entry
    const activityPayload = {
      lead: leadId,
      action: 'Demo Scheduled',
      performedBy: req.userId,
      role: req.userRole,
      metadata: {
        demoId: demoDoc._id.toString(),
        demoDate: demoDateVal,
        demoTime: String(demoTime).trim(),
        status: demoStatus,
        remarks: demoRemarks,
        salesAgentId: assignedSalesAgentId.toString(),
        salesAgentName,
        assignedByName,
        googleMapsUrl,
      },
    };
    if (useTransaction) {
      await LeadActivity.create([activityPayload], { session });
      await session.commitTransaction();
    } else {
      await LeadActivity.create(activityPayload);
    }
    session.endSession();

    const populated = await Demo.findById(demoDoc._id)
      .populate('salesAgent', 'fullName email username agentRole phone')
      .populate('assignedBy', 'fullName email username agentRole')
      .populate('updatedBy', 'fullName email username agentRole');

    const whatsAppMessage = generateDemoWhatsAppMessage({
      hospitalName: lead.organizationName,
      address: lead.address,
      demoDate: demoDateVal,
      demoTime: String(demoTime).trim(),
      salesAgentName,
      contactPerson: lead.primaryContact?.name,
      contactPhone: lead.primaryContact?.phone,
      remarks: demoRemarks,
      googleMapsUrl,
      lead,
      isRescheduled: false,
    });

    res.status(201).json({ demo: populated, latestDemo: lead.latestDemo, googleMapsUrl, whatsAppMessage });
  } catch (err) {
    await abortSafely();
    next(err);
  }
};

exports.updateDemoStatus = async (req, res, next) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    const { id: leadId, demoId } = req.params;
    const { status, remarks, demoDate, demoTime } = req.body;

    const lead = await Lead.findById(leadId).populate('primaryContact').session(session);
    if (!lead) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ message: 'Lead not found' });
    }

    const demo = await Demo.findOne({ _id: demoId, lead: leadId }).session(session);
    if (!demo) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ message: 'Demo record not found' });
    }

    const isAdmin = req.userRole === 'ADMIN' || req.user?.role?.toUpperCase() === 'ADMIN' || (req.agentRole && req.agentRole.toLowerCase() === 'admin');
    const isOwner = lead.currentOwner?.toString() === req.userId;
    const isAssignedSalesAgent = demo.salesAgent?.toString() === req.userId;
    const isAgent = req.userRole === 'AGENT' || req.user?.role?.toUpperCase() === 'AGENT';
    if (!isAdmin && !isOwner && !isAssignedSalesAgent && !isAgent) {
      await session.abortTransaction();
      session.endSession();
      return res.status(403).json({ message: 'Forbidden: You can only update demos assigned to you or your leads' });
    }

    const targetStatus = status.trim();

    // Require Demo Remarks/Notes when marking a Demo as Done or Not Done
    if (['Done', 'Not Done'].includes(targetStatus)) {
      if (!remarks || !remarks.trim()) {
        await session.abortTransaction();
        session.endSession();
        return res.status(400).json({ message: 'Demo remarks are required when marking a demo as Done or Not Done' });
      }
    }

    // Do not allow a future scheduled Demo to be marked Done before its scheduled time
    const targetDate = demoDate ? demoDate : demo.demoDate;
    const targetTime = demoTime ? demoTime.trim() : demo.demoTime;

    if (targetStatus === 'Done') {
      const scheduledDateTime = getScheduledDateTime(targetDate, targetTime);
      const now = new Date();
      if (scheduledDateTime > now) {
        await session.abortTransaction();
        session.endSession();
        return res.status(400).json({
          message: 'Cannot mark a scheduled demo as Done before its scheduled date and time',
        });
      }
    }

    const updaterName = req.user?.fullName || req.user?.username || 'Agent';
    const oldStatus = demo.status;
    const oldDate = demo.demoDate;
    const oldTime = demo.demoTime;
    const oldRemarks = demo.remarks;

    // Resolve latest hospital Google Maps location
    const mapLocation = resolveHospitalMapsLocation(lead);
    const googleMapsUrl = mapLocation.isAvailable ? mapLocation.url : null;

    demo.status = targetStatus;
    if (remarks !== undefined) demo.remarks = remarks.trim();
    if (demoDate) demo.demoDate = new Date(demoDate);
    if (demoTime) demo.demoTime = demoTime.trim();
    demo.googleMapsUrl = googleMapsUrl;
    demo.updatedBy = req.userId;
    await demo.save({ session });

    // Update latestDemo on Lead
    lead.latestDemo = {
      demoId: demo._id,
      demoDate: demo.demoDate,
      demoTime: demo.demoTime,
      status: demo.status,
      remarks: demo.remarks,
      salesAgent: demo.salesAgent,
      salesAgentName: lead.latestDemo?.salesAgentName || updaterName,
      assignedBy: demo.assignedBy || lead.latestDemo?.assignedBy,
      assignedByName: lead.latestDemo?.assignedByName || updaterName,
      updatedBy: req.userId,
      updatedByName: updaterName,
      googleMapsUrl,
      scheduledAt: lead.latestDemo?.scheduledAt || demo.createdAt,
      updatedAt: new Date(),
    };
    lead.updatedBy = req.userId;
    lead.updatedByName = updaterName;
    await lead.save({ session });

    const isReschedule = (demoDate && new Date(demoDate).getTime() !== new Date(oldDate).getTime()) || (demoTime && demoTime.trim() !== oldTime);
    const actionName = isReschedule ? 'Demo Rescheduled' : (oldStatus !== targetStatus ? 'Demo Status Updated' : 'Demo Updated');

    // Activity log entry
    await LeadActivity.create([{
      lead: leadId,
      action: actionName,
      performedBy: req.userId,
      role: req.userRole,
      metadata: {
        demoId: demo._id.toString(),
        previousStatus: oldStatus,
        newStatus: demo.status,
        previousDate: oldDate,
        newDate: demo.demoDate,
        previousTime: oldTime,
        newTime: demo.demoTime,
        previousRemarks: oldRemarks,
        newRemarks: demo.remarks,
        salesAgentId: demo.salesAgent ? demo.salesAgent.toString() : null,
        salesAgentName: lead.latestDemo?.salesAgentName,
        assignedByName: lead.latestDemo?.assignedByName,
        updatedByName: updaterName,
        googleMapsUrl,
      },
    }], { session });

    await session.commitTransaction();
    session.endSession();

    const populated = await Demo.findById(demo._id)
      .populate('salesAgent', 'fullName email username agentRole phone')
      .populate('assignedBy', 'fullName email username agentRole')
      .populate('updatedBy', 'fullName email username agentRole');

    const whatsAppMessage = generateDemoWhatsAppMessage({
      hospitalName: lead.organizationName,
      address: lead.address,
      demoDate: demo.demoDate,
      demoTime: demo.demoTime,
      salesAgentName: lead.latestDemo?.salesAgentName || updaterName,
      contactPerson: lead.primaryContact?.name,
      contactPhone: lead.primaryContact?.phone,
      remarks: demo.remarks,
      googleMapsUrl,
      lead,
      isRescheduled: isReschedule,
    });

    res.json({ demo: populated, latestDemo: lead.latestDemo, googleMapsUrl, whatsAppMessage });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    next(err);
  }
};

exports.listDemos = async (req, res, next) => {
  try {
    const leadId = req.params.id;
    const lead = await Lead.findById(leadId);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });

    const demos = await Demo.find({ lead: leadId })
      .sort({ demoDate: -1, createdAt: -1 })
      .populate('salesAgent', 'fullName email username agentRole phone')
      .populate('assignedBy', 'fullName email username agentRole')
      .populate('updatedBy', 'fullName email username agentRole');

    res.json({ demos });
  } catch (err) {
    next(err);
  }
};
