import React, { useEffect, useState } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { useGetDashboardDataQuery, useGetSubmissionsQuery } from '../../store/api/dashboardApi';
import DashboardSkeleton from '../../components/skeletons/DashboardSkeleton';
import SubmissionsSkeleton from '../../components/skeletons/SubmissionsSkeleton';
import {useDebounce} from '../../hooks/useDebounce';
import { useCreateQuestionResponsesMutation, useDeleteSubmissionMutation, useGetQuoteDetailsQuery, useUpdateQuestionResponsesForSubmittedMutation } from '../../store/api/user/quoteApi';
import QuestionsForm from '../../components/user/forms/QuestionsForm';
import { transformSubmissionData } from '../../utils/transformSubmissionData';
import { transformQuestionAnswersToAPIFormat } from '../../utils/transformQuestionAnswersToAPIFormat';
import { set } from 'date-fns';
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, Snackbar, Alert, Tooltip as MuiTooltip } from '@mui/material';
import { Mail, Phone, CalendarCheck } from 'lucide-react';

// Format a GHL booking time in the calendar's timezone when known, else the browser's.
const formatBookingTime = (iso, timeZone) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const opts = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' };
  try {
    return d.toLocaleString(undefined, timeZone ? { ...opts, timeZone } : opts);
  } catch {
    return d.toLocaleString(undefined, opts);
  }
};
import { QuoteDetailsModal } from './QuoteDetailsModal';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

const STATUS_COLORS = {
  submitted: 'success',
  draft: 'warning',
  responses_completed: 'info',
  declined: 'error',
  packages_selected: 'secondary',
  expired: 'default',
};

// Service display: icon + short label. Max 3 visible, then "+N more"
const getServiceIcon = (name) => {
  const n = (name || '').toLowerCase();
  if (n.includes('first') || n.includes('residential')) return '🏠';
  if (n.includes('window')) return '🪟';
  if (n.includes('carpet')) return '🧹';
  if (n.includes('garage')) return '🚗';
  if (n.includes('commercial')) return '🏢';
  return '🧹';
};
const shortenServiceName = (name) => {
  if (!name) return '';
  let s = name.replace(/^(residential|commercial):\s*/i, '').trim();
  if (s === 'Window Cleaning') return 'Window';
  if (s === 'Carpet Cleaning') return 'Carpet';
  if (s === 'Garage Clean-up') return 'Garage';
  if (s === 'First Cleaning') return 'First Cleaning';
  return s.length > 18 ? s.slice(0, 16) + '…' : s;
};

const Dashboard = () => {
  const [dateRange, setDateRange] = useState({ startDate: '', endDate: '' });
  const [page, setPage] = useState(1);

  const [status, setStatus] = useState('');
  const [booked, setBooked] = useState('');
  const [search, setSearch] = useState('');
  const [pageSize, setPageSize] = useState(10);

  const [selectedSubmissionId, setSelectedSubmissionId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [editedData, setEditedData] = useState(null);

  const [isSubmitted, setIsSubmitted] = useState(false);
  const [editSnackbar, setEditSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [submissionToDelete, setSubmissionToDelete] = useState(null);

  const debouncedSearchTerm = useDebounce(search, 500)

  const [updateQuestionResponses] = useCreateQuestionResponsesMutation();
  const [updateQuestionResponsesForSubmitted] = useUpdateQuestionResponsesForSubmittedMutation();
  const [deleteSubmission, { isLoading: isDeletingSubmission }] = useDeleteSubmissionMutation();

  const {
    data: submissionDataDetails,
    isSuccess,
    isFetching,
  } = useGetQuoteDetailsQuery(selectedSubmissionId, {
    refetchOnMountOrArgChange: true,
  });

  console.log(isSubmitted, 'isSubmitted')
  useEffect(() => {
    console.log(submissionDataDetails?.status, 'submissionDataDetails');
    if (isSuccess && submissionDataDetails?.status === 'approved') {
      setIsSubmitted(true);
    }else{
      setIsSubmitted(false);
    }
  }, [submissionDataDetails]);

  const {
    data: dashboardData,
    isLoading: dashboardLoading,
    error: dashboardError,
    refetch: refetchDashboard,
  } = useGetDashboardDataQuery({
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
  });

  const {
    data: submissionData,
    isLoading: submissionsLoading,
    isFetching: submissionsFetching,
    error: submissionsError,
    refetch: refetchSubmissions,
  } = useGetSubmissionsQuery({
    startDate: dateRange.startDate,
    endDate: dateRange.endDate,
    page,
    pageSize,
    status,
    booked,
    search:debouncedSearchTerm,
  });

  const handleViewSubmission = (submissionId) => {
    // console.log('Viewing submission:', submissionId, isSubmitted);
    setSelectedSubmissionId(submissionId);
    setIsModalOpen(true);
    setIsEditMode(false);
    setIsSubmitted(false);
  };

  const handleDeleteClick = (submission) => {
    setSubmissionToDelete(submission);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!submissionToDelete) return;

    try {
      await deleteSubmission({ submissionId: submissionToDelete.id }).unwrap();
      setDeleteDialogOpen(false);
      setSubmissionToDelete(null);

      if (selectedSubmissionId === submissionToDelete.id) {
        setIsModalOpen(false);
        setSelectedSubmissionId(null);
        setIsEditMode(false);
        setEditedData(null);
        setIsSubmitted(false);
      }

      refetchSubmissions();
      refetchDashboard();
      setEditSnackbar({
        open: true,
        message: 'Submission deleted successfully.',
        severity: 'success',
      });
    } catch (error) {
      setEditSnackbar({
        open: true,
        message: error?.data?.detail || error?.data?.message || error?.message || 'Failed to delete submission.',
        severity: 'error',
      });
    }
  };

  const handleEdit = () => {
    setIsEditMode(true);
    setEditedData(transformSubmissionData(submissionDataDetails));
  };

  const handleCancelEdit = () => {
    setIsEditMode(false);
    setEditedData(null);
    setIsSubmitted(false);
  };

  console.log(editedData, 'editedData')

  const handleUpdate = (updatedAnswers) => {
    console.log('Updated Answers:', updatedAnswers);
    setEditedData(prev => ({
      ...prev,
      ...updatedAnswers
    }));
  };

  const handleSaveEdit = async () => {
    const { submission_id, selectedServices, questionAnswers } = editedData;
    try {
      const serviceResponses = transformQuestionAnswersToAPIFormat(
        questionAnswers,
        selectedServices.map(ss => ({ id: ss.id }))
      );

      console.log(serviceResponses, 'serviceResponses') 

      const responsePromises = selectedServices.map(async (service) => {
        const responses = serviceResponses[service.id] || [];
        
        if (responses.length === 0) {
          console.log(`No responses for service ${service.id}, skipping...`);
          return;
        }

        const payload = { responses };

        console.log(payload, 'payload')
        
        try {
          let result;
          if (isSubmitted) {
            result = await updateQuestionResponsesForSubmitted({
              submissionId: submission_id,
              serviceId: service.id,
              payload
            }).unwrap();
          } else {
            result = await updateQuestionResponses({
              submissionId: submission_id,
              serviceId: service.id,
              payload
            }).unwrap();
          }
          setIsSubmitted(false);
          console.log(`Responses submitted for service ${service.id}:`, result);
          return result;
        } catch (error) {
          console.error(`Failed to submit responses for service ${service.id}:`, error);
          throw new Error(`Failed to submit responses for ${service.name}`);
        }
      });

      await Promise.all(responsePromises);
      refetchSubmissions();
      setEditSnackbar({ open: true, message: 'Quote updated successfully!', severity: 'success' });
      setIsEditMode(false);
      setEditedData(null);
      // Keep main Quote Details modal open (do not setIsModalOpen(false) or clear selectedSubmissionId)
    } catch (error) {
      console.error('Error updating quote:', error);
      setEditSnackbar({
        open: true,
        message: error?.message || 'Failed to update quote. Please try again.',
        severity: 'error',
      });
    }
  };

  if (dashboardLoading || !dashboardData) {
    return <DashboardSkeleton />;
  }

  if (dashboardError) {
    return (
      <div style={{ padding: '32px', backgroundColor: '#f9fafb', minHeight: '100vh' }}>
        <div style={{ border: '1px solid #fecaca', borderLeft: '4px solid #ef4444', borderRadius: '8px', padding: '16px', backgroundColor: '#fef2f2' }}>
          <p style={{ color: '#991b1b', fontWeight: 600, margin: 0, fontSize: '14px' }}>Error loading dashboard</p>
        </div>
      </div>
    );
  }

  const { statistics = {}, charts = {} } = dashboardData;
  const submissions = submissionData || {};

  // Enhanced metrics with all data
  const metrics = [
    {
      label: 'Total Revenue',
      value: `$${(statistics.total_worth || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`,
      color: '#3b82f6',
      subtitle: 'from all submissions',
    },
    {
      label: 'Total Submissions',
      value: statistics.total_submissions || 0,
      color: '#10b981',
      subtitle: `${statistics.submitted_count || 0} submitted`,
    },
    {
      label: 'Conversion Rate',
      value: `${(statistics.conversion_rate || 0).toFixed(1)}%`,
      color: '#f59e0b',
      subtitle: 'success rate',
    },
    {
      label: 'Avg Order Value',
      value: `$${(statistics.average_order_value || 0).toFixed(0)}`,
      color: '#8b5cf6',
      subtitle: 'per order',
    },
  ];

  // Calculate pagination range
  const totalPages = Math.ceil((submissions.count || 0) / pageSize);
  const maxPagesToShow = 7;
  let startPage = Math.max(1, page - Math.floor(maxPagesToShow / 2));
  let endPage = Math.min(totalPages, startPage + maxPagesToShow - 1);
  if (endPage - startPage < maxPagesToShow - 1) {
    startPage = Math.max(1, endPage - maxPagesToShow + 1);
  }

  return (
    <div style={{backgroundColor: '#f9fafb', minHeight: '100vh', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', position: 'relative' }}>
      {/* Header */}
      <div style={{ marginBottom: '32px' }}>
        <h1 style={{color: '#111827', margin: '0 0 8px 0' }} className='font-normal text-4xl'>
          Dashboard
        </h1>
        <p style={{ fontSize: '14px', color: '#6b7280', margin: 0 }}>
          Welcome back! Here's what's happening with your business today.
        </p>
      </div>

      {/* Date Filter Card */}
      <div style={{ marginBottom: '32px', border: '1px solid #e5e7eb', borderRadius: '8px', backgroundColor: '#fff', padding: '20px' }}>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="date"
            value={dateRange.startDate}
            onChange={(e) => setDateRange({ ...dateRange, startDate: e.target.value })}
            style={{ padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '13px', fontFamily: 'inherit' }}
          />
          <input
            type="date"
            value={dateRange.endDate}
            onChange={(e) => setDateRange({ ...dateRange, endDate: e.target.value })}
            style={{ padding: '8px 12px', border: '1px solid #d1d5db', borderRadius: '6px', fontSize: '13px', fontFamily: 'inherit' }}
          />
          <button
            onClick={() => {
              setPage(1);
              refetch();
            }}
            style={{
              padding: '8px 16px',
              backgroundColor: '#3b82f6',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 500,
              fontSize: '13px',
              cursor: 'pointer',
              transition: 'background-color 0.2s',
            }}
            onMouseEnter={(e) => e.target.style.backgroundColor = '#2563eb'}
            onMouseLeave={(e) => e.target.style.backgroundColor = '#3b82f6'}
          >
            Apply Filter
          </button>
          <button
            onClick={() => {
              setDateRange({ startDate: '', endDate: '' });
              setPage(1);
              refetch();
            }}
            style={{
              padding: '8px 16px',
              backgroundColor: '#fff',
              color: '#374151',
              border: '1px solid #d1d5db',
              borderRadius: '6px',
              fontWeight: 500,
              fontSize: '13px',
              cursor: 'pointer',
              transition: 'background-color 0.2s',
            }}
            onMouseEnter={(e) => e.target.style.backgroundColor = '#f3f4f6'}
            onMouseLeave={(e) => e.target.style.backgroundColor = '#fff'}
          >
            Clear
          </button>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '16px', marginBottom: '32px' }}>
        {metrics.map((metric, idx) => (
          <div
            key={idx}
            style={{
              border: '1px solid #e5e7eb',
              borderRadius: '8px',
              backgroundColor: '#fff',
              padding: '20px',
              transition: 'all 0.2s',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = '#d1d5db';
              e.currentTarget.style.boxShadow = '0 1px 2px rgba(0,0,0,0.05)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = '#e5e7eb';
              e.currentTarget.style.boxShadow = 'none';
            }}
          >
            <p style={{ fontSize: '11px', color: '#6b7280', margin: '0 0 12px 0', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              {metric.label}
            </p>
            <p style={{ fontSize: '26px', fontWeight: 700, color: '#111827', margin: '0 0 12px 0' }}>
              {metric.value}
            </p>
            {/* <p style={{ fontSize: '12px', color: '#9ca3af', margin: 0 }}>
              {metric.subtitle}
            </p> */}
            {/* <div style={{ width: '4px', height: '4px', borderRadius: '50%', backgroundColor: metric.color, marginTop: '8px' }} /> */}
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '16px', marginBottom: '32px' }}>
        {/* Status Breakdown */}
        <div style={{ border: '1px solid #e5e7eb', borderRadius: '8px', backgroundColor: '#fff', padding: '20px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 16px 0', color: '#111827' }}>Order Status</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {statistics.status_breakdown?.map((status, idx) => (
              <div key={idx}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <span style={{ fontSize: '13px', color: '#374151', textTransform: 'capitalize' }}>
                    {status.status.replace(/_/g, ' ')}
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: '#111827' }}>
                    {status.count}
                  </span>
                </div>
                <div style={{ height: '6px', backgroundColor: '#e5e7eb', borderRadius: '3px', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${(status.count / statistics.total_submissions) * 100}%`,
                      backgroundColor: COLORS[idx % COLORS.length],
                      transition: 'width 0.3s',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Property Type Breakdown */}
        <div style={{ border: '1px solid #e5e7eb', borderRadius: '8px', backgroundColor: '#fff', padding: '20px' }}>
          <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 16px 0', color: '#111827' }}>Revenue by Property Type</h3>
          <ResponsiveContainer width="100%" height={250}>
            <PieChart>
              <Pie
                data={charts.property_type_breakdown || []}
                dataKey="revenue"
                nameKey="type"
                cx="50%"
                cy="50%"
                outerRadius={80}
                label={({ type, revenue }) => `${type}: $${(revenue / 1000).toFixed(1)}k`}
              >
                {charts.property_type_breakdown?.map((_, idx) => (
                  <Cell key={`cell-${idx}`} fill={COLORS[idx % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip formatter={(val) => `$${val.toLocaleString(undefined, { maximumFractionDigits: 0 })}`} />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Monthly Performance */}
      <div style={{ border: '1px solid #e5e7eb', borderRadius: '8px', backgroundColor: '#fff', padding: '20px', marginBottom: '32px' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 16px 0', color: '#111827' }}>Monthly Performance</h3>
        <ResponsiveContainer width="100%" height={360}>
          <BarChart data={charts.monthly_sales_trend || []} barCategoryGap="20%">
            <CartesianGrid strokeDasharray="0" stroke="#f3f4f6" vertical={false} />
            <XAxis dataKey="month_name" stroke="#9ca3af" style={{ fontSize: '12px' }} />
            <YAxis yAxisId="left" stroke="#9ca3af" style={{ fontSize: '12px' }} allowDecimals={false} />
            <YAxis
              yAxisId="right"
              orientation="right"
              stroke="#9ca3af"
              style={{ fontSize: '12px' }}
              tickFormatter={(val) => `$${(val / 1000).toFixed(0)}k`}
            />
            <Tooltip
              contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', backgroundColor: '#fff' }}
              formatter={(value, name) => {
                if (name === 'Revenue ($)') {
                  return [`$${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}`, name];
                }
                return [value, name];
              }}
            />
            <Legend wrapperStyle={{ paddingTop: '16px' }} />
            <Bar yAxisId="left" dataKey="total_submissions" fill="#3b82f6" name="Submissions" radius={[4, 4, 0, 0]} />
            <Bar yAxisId="left" dataKey="approved_orders" fill="#10b981" name="Approved" radius={[4, 4, 0, 0]} />
            <Bar yAxisId="left" dataKey="draft_orders" fill="#f59e0b" name="Draft" radius={[4, 4, 0, 0]} />
            <Bar yAxisId="left" dataKey="declined_orders" fill="#ef4444" name="Declined" radius={[4, 4, 0, 0]} />
            <Bar yAxisId="right" dataKey="revenue" fill="#8b5cf6" name="Revenue ($)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Daily Activity */}
      <div style={{ border: '1px solid #e5e7eb', borderRadius: '8px', backgroundColor: '#fff', padding: '20px', marginBottom: '32px' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 16px 0', color: '#111827' }}>Daily Activity</h3>
        <ResponsiveContainer width="100%" height={250}>
          <LineChart data={charts.daily_trend || []}>
            <CartesianGrid strokeDasharray="0" stroke="#f3f4f6" vertical={false} />
            <XAxis dataKey="date" stroke="#9ca3af" style={{ fontSize: '12px' }} />
            <YAxis yAxisId="left" stroke="#9ca3af" style={{ fontSize: '12px' }} />
            <YAxis yAxisId="right" orientation="right" stroke="#9ca3af" style={{ fontSize: '12px' }} />
            <Tooltip contentStyle={{ borderRadius: '8px', border: '1px solid #e5e7eb', backgroundColor: '#fff' }} />
            <Legend wrapperStyle={{ paddingTop: '16px' }} />
            <Line yAxisId="left" type="monotone" dataKey="submissions" stroke="#3b82f6" strokeWidth={2} dot={false} name="Submissions" />
            <Line yAxisId="right" type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={2} dot={false} name="Revenue ($)" />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Lead Sources Table */}
      <div style={{ border: '1px solid #e5e7eb', borderRadius: '8px', backgroundColor: '#fff', padding: '20px', marginBottom: '32px' }}>
        <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 16px 0', color: '#111827' }}>Lead Source Performance</h3>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #e5e7eb' }}>
                <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Source</th>
                <th style={{ padding: '12px 0', textAlign: 'right', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Total</th>
                <th style={{ padding: '12px 0', textAlign: 'right', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Submitted</th>
                <th style={{ padding: '12px 0', textAlign: 'right', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Draft</th>
                <th style={{ padding: '12px 0', textAlign: 'right', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Completed</th>
                <th style={{ padding: '12px 0', textAlign: 'right', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Revenue</th>
              </tr>
            </thead>
            <tbody>
              {charts.heard_about_us?.map((source, idx) => (
                <tr
                  key={idx}
                  style={{ borderBottom: '1px solid #f3f4f6', transition: 'background-color 0.2s' }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f9fafb'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <td style={{ padding: '12px 0', color: '#374151', fontWeight: 500 }}>{source.source}</td>
                  <td style={{ padding: '12px 0', textAlign: 'right', color: '#374151' }}>{source.total}</td>
                  <td style={{ padding: '12px 0', textAlign: 'right', color: '#374151' }}>{source.submitted}</td>
                  <td style={{ padding: '12px 0', textAlign: 'right', color: '#374151' }}>{source.draft}</td>
                  <td style={{ padding: '12px 0', textAlign: 'right', color: '#374151' }}>{source.responses_completed}</td>
                  <td style={{ padding: '12px 0', textAlign: 'right', color: '#10b981', fontWeight: 600 }}>
                    ${source.total_value.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* All Submissions Table */}
      <div style={{ border: '1px solid #e5e7eb', borderRadius: '8px', backgroundColor: '#fff', padding: '20px' }}>
        <div className='flex justify-between'>
          <div style={{ marginBottom: '16px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: 600, margin: '0 0 4px 0', color: '#111827' }}>All Submissions</h3>
            <p style={{ fontSize: '12px', color: '#6b7280', margin: 0 }}>Total {submissions.count || 0} submissions</p>
          </div>
          <div className='space-x-3'>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1); // Reset to first page
              }}
              style={{
                padding: '8px 12px',
                border: '1px solid #d1d5db',
                borderRadius: '6px',
                fontSize: '13px',
                fontFamily: 'inherit',
              }}
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="approved">Approved</option>
              <option value="submitted">Submitted</option>
            </select>

            <select
              value={booked}
              onChange={(e) => {
                setBooked(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '8px 12px',
                border: '1px solid #d1d5db',
                borderRadius: '6px',
                fontSize: '13px',
                fontFamily: 'inherit',
              }}
            >
              <option value="">All Bookings</option>
              <option value="true">Booked</option>
              <option value="false">Not booked</option>
            </select>

            <input
              type="text"
              placeholder="Search by name"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              style={{
                padding: '8px 12px',
                border: '1px solid #d1d5db',
                borderRadius: '6px',
                fontSize: '13px',
                fontFamily: 'inherit',
              }}
            />
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              style={{
                padding: '8px 12px',
                border: '1px solid #d1d5db',
                borderRadius: '6px',
                fontSize: '13px',
                fontFamily: 'inherit',
              }}
            >
              <option value={10}>10 / page</option>
              <option value={20}>20 / page</option>
              <option value={50}>50 / page</option>
            </select>
          </div>
        </div>
        {submissionsFetching? (
          <SubmissionsSkeleton />
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #e5e7eb' }}>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Customer</th>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Property</th>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Address</th>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Requested Service</th>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Status</th>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Amount</th>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Date</th>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Booking</th>
                  <th style={{ padding: '12px 0', textAlign: 'left', fontWeight: 600, color: '#6b7280', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {submissions.results?.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '40px 0', color: '#6b7280', fontSize: '14px' }}>
                      No submissions found.
                    </td>
                  </tr>
                ) : (
                submissions.results?.map((sub) => (
                  <tr
                    key={sub.id}
                    style={{ borderBottom: '1px solid #f3f4f6', transition: 'background-color 0.2s' }}
                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f9fafb'}
                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                  >
                    <td style={{ padding: '12px 0' }}>
                      <div style={{ fontSize: '15px', fontWeight: 600, color: '#111827' }}>{sub.customer_name}</div>
                      {sub.company_name && <div style={{ fontSize: '12px', color: '#9ca3af', marginTop: '2px' }}>{sub.company_name}</div>}
                      {sub.customer_email && (
                        <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Mail size={12} style={{ flexShrink: 0 }} />
                          {sub.customer_email}
                        </div>
                      )}
                      {sub.customer_phone && (
                        <div style={{ fontSize: '12px', color: '#6b7280', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <Phone size={12} style={{ flexShrink: 0 }} />
                          {sub.customer_phone}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '12px 0', color: '#374151' }}>{sub.property_type_display}</td>
                    <td style={{ padding: '12px 0', color: '#374151', maxWidth: '140px' }}>
                      {(sub.street_address || sub.city) ? (
                        <MuiTooltip title={[sub.street_address, sub.city].filter(Boolean).join(', ')} placement="top" arrow>
                          <div style={{ cursor: 'help' }}>
                            {sub.street_address && (
                              <div style={{ fontSize: '12px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '130px' }}>
                                {sub.street_address.length > 22 ? sub.street_address.slice(0, 20) + '…' : sub.street_address}
                              </div>
                            )}
                            {sub.city && <div style={{ fontSize: '12px', color: '#6b7280' }}>{sub.city}</div>}
                            {!sub.street_address && !sub.city && '—'}
                          </div>
                        </MuiTooltip>
                      ) : '—'}
                    </td>
                    <td style={{ padding: '12px 0', maxWidth: '180px' }}>
                      {sub.selected_services?.length ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                          {sub.selected_services.slice(0, 3).map((svc, i) => (
                            <span
                              key={i}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                backgroundColor: '#f3f4f6',
                                fontSize: '11px',
                                color: '#374151',
                              }}
                            >
                              {getServiceIcon(svc)}{shortenServiceName(svc)}
                            </span>
                          ))}
                          {sub.selected_services.length > 3 && (
                            <span style={{ fontSize: '11px', color: '#6b7280' }}>+{sub.selected_services.length - 3} more</span>
                          )}
                        </div>
                      ) : '—'}
                    </td>
                    <td style={{ padding: '12px 0' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '4px 8px',
                        borderRadius: '4px',
                        backgroundColor: STATUS_COLORS[sub.status],
                      //   color: '#fff',
                        fontSize: '11px',
                        fontWeight: 600,
                      }}>
                        {sub.status_display}
                      </span>
                    </td>
                    <td style={{ padding: '12px 0', color: '#111827', fontWeight: 600 }}>
                      ${parseFloat(sub.final_total).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    </td>
                    <td style={{ padding: '12px 0', color: '#6b7280', fontSize: '12px' }}>
                      {new Date(sub.created_at).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '12px 8px 12px 0' }}>
                      {sub.is_booked ? (
                        <MuiTooltip
                          title={
                            sub.booked_at
                              ? `Booked via calendar on ${formatBookingTime(sub.booked_at)}`
                              : 'Booked via calendar'
                          }
                          placement="top"
                          arrow
                        >
                          <div style={{ cursor: 'help' }}>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: '4px',
                              backgroundColor: '#dcfce7',
                              color: '#166534',
                              fontSize: '11px',
                              fontWeight: 600,
                            }}>
                              <CalendarCheck size={12} />
                              Booked
                            </span>
                            {sub.booking_start_at && (
                              <div style={{ fontSize: '11px', color: '#6b7280', marginTop: '3px', whiteSpace: 'nowrap' }}>
                                {formatBookingTime(sub.booking_start_at, sub.booking_timezone)}
                              </div>
                            )}
                          </div>
                        </MuiTooltip>
                      ) : (
                        <span style={{
                          display: 'inline-block',
                          padding: '3px 8px',
                          borderRadius: '4px',
                          backgroundColor: '#f3f4f6',
                          color: '#6b7280',
                          fontSize: '11px',
                          fontWeight: 500,
                        }}>
                          Not booked
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px 0' }}>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        onClick={() => handleViewSubmission(sub.id)}
                        style={{
                          padding: '6px 12px',
                          backgroundColor: '#3b82f6',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                      >
                        View
                      </button>
                      <button
                        onClick={() => handleDeleteClick(sub)}
                        style={{
                          padding: '6px 12px',
                          backgroundColor: '#ef4444',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                  </tr>
                ))
              )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', gap: '4px', marginTop: '20px', paddingTop: '20px', borderTop: '1px solid #e5e7eb', flexWrap: 'wrap' }}>
            <button
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page === 1}
              style={{
                padding: '6px 10px',
                border: '1px solid #d1d5db',
                borderRadius: '4px',
                backgroundColor: '#fff',
                color: '#374151',
                fontSize: '12px',
                fontWeight: 500,
                cursor: page === 1 ? 'default' : 'pointer',
                opacity: page === 1 ? 0.5 : 1,
              }}
            >
              ← Prev
            </button>
            {startPage > 1 && (
              <>
                <button
                  onClick={() => setPage(1)}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #d1d5db',
                    borderRadius: '4px',
                    backgroundColor: '#fff',
                    color: '#374151',
                    fontSize: '12px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  1
                </button>
                {startPage > 2 && <span style={{ padding: '6px 4px', color: '#9ca3af' }}>...</span>}
              </>
            )}
            {Array.from({ length: endPage - startPage + 1 }).map((_, idx) => {
              const pageNum = startPage + idx;
              return (
                <button
                  key={pageNum}
                  onClick={() => setPage(pageNum)}
                  style={{
                    padding: '6px 10px',
                    border: pageNum === page ? 'none' : '1px solid #d1d5db',
                    borderRadius: '4px',
                    backgroundColor: pageNum === page ? '#3b82f6' : '#fff',
                    color: pageNum === page ? '#fff' : '#374151',
                    fontSize: '12px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  {pageNum}
                </button>
              );
            })}
            {endPage < totalPages && (
              <>
                {endPage < totalPages - 1 && <span style={{ padding: '6px 4px', color: '#9ca3af' }}>...</span>}
                <button
                  onClick={() => setPage(totalPages)}
                  style={{
                    padding: '6px 10px',
                    border: '1px solid #d1d5db',
                    borderRadius: '4px',
                    backgroundColor: '#fff',
                    color: '#374151',
                    fontSize: '12px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  {totalPages}
                </button>
              </>
            )}
            <button
              onClick={() => setPage(Math.min(totalPages, page + 1))}
              disabled={page === totalPages}
              style={{
                padding: '6px 10px',
                border: '1px solid #d1d5db',
                borderRadius: '4px',
                backgroundColor: '#fff',
                color: '#374151',
                fontSize: '12px',
                fontWeight: 500,
                cursor: page === totalPages ? 'default' : 'pointer',
                opacity: page === totalPages ? 0.5 : 1,
              }}
            >
              Next →
            </button>
          </div>
        )}
      </div>
      {!isEditMode ? (
        <QuoteDetailsModal
          open={isModalOpen}
          onClose={() => {
            setIsModalOpen(false)
            setIsEditMode(false)
            setEditedData(null)
            setSelectedSubmissionId(null)
            setIsSubmitted(false)
            refetchSubmissions();
          }}
          data={submissionDataDetails}
          isLoading={isFetching}
          onEdit={handleEdit}
          isSubmitted={isSubmitted}
        />
      ) : (
        <Dialog
          open={isModalOpen}
          onClose={() => {
            setIsModalOpen(false)
            setIsEditMode(false)
            setEditedData(null)
          }}
          fullWidth
          maxWidth="md"
          scroll="paper"
        >
          <DialogContent dividers>
            <div className='space-y-4'>
                <QuestionsForm data={editedData} onUpdate={(updates) => handleUpdate(updates)} />
              <div
                style={{ display: "flex", justifyContent: "end", marginBottom: "20px" }}
              >
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    onClick={handleCancelEdit}
                    style={{
                      padding: "8px 16px",
                      backgroundColor: "#6b7280",
                      color: "white",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontSize: "14px",
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveEdit}
                    style={{
                      padding: "8px 16px",
                      backgroundColor: "#10b981",
                      color: "white",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontSize: "14px",
                    }}
                  >
                    Save Changes
                  </button>
                </div>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
      <Snackbar
        open={editSnackbar.open}
        autoHideDuration={6000}
        onClose={() => setEditSnackbar((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          onClose={() => setEditSnackbar((s) => ({ ...s, open: false }))}
          severity={editSnackbar.severity}
          sx={{ width: '100%' }}
        >
          {editSnackbar.message}
        </Alert>
      </Snackbar>

      <Dialog open={deleteDialogOpen} onClose={() => !isDeletingSubmission && setDeleteDialogOpen(false)}>
        <DialogTitle>Delete Submission</DialogTitle>
        <DialogContent>
          Are you sure you want to delete the submission for{' '}
          <strong>{submissionToDelete?.customer_name || 'this customer'}</strong>?
          This action cannot be undone.
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setDeleteDialogOpen(false)} disabled={isDeletingSubmission}>
            Cancel
          </Button>
          <Button
            onClick={handleDeleteConfirm}
            color="error"
            variant="contained"
            disabled={isDeletingSubmission}
          >
            {isDeletingSubmission ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogActions>
      </Dialog>
    </div>
  );
};

export default Dashboard;