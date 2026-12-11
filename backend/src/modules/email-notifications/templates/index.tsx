import { ReactNode } from 'react'
import { MedusaError } from '@medusajs/framework/utils'
import { InviteUserEmail, INVITE_USER, isInviteUserData } from './invite-user'
import { OrderPlacedTemplate, ORDER_PLACED, isOrderPlacedTemplateData } from './order-placed'
import {
  OrderShippedTemplate,
  ORDER_SHIPPED,
  isOrderShippedTemplateData,
} from './order-shipped'
import {
  ContactSubmissionEmail,
  CONTACT_SUBMISSION,
  isContactSubmissionData,
} from './contact-submission'
import {
  CART_REMINDER,
  CartReminderEmail,
  isCartReminderData,
} from './cart-reminder'
import {
  ORDER_PRODUCTION_STAGE,
  OrderProductionStageTemplate,
  isOrderProductionStageData,
} from './order-production-stage'
import {
  MONTHLY_DIGEST,
  MonthlyDigestEmail,
  isMonthlyDigestData,
} from './monthly-digest'
import {
  WEEKLY_REPORT,
  WeeklyReportEmail,
  isWeeklyReportData,
} from './weekly-report'
import {
  REORDER_REMINDER,
  ReorderReminderEmail,
  isReorderReminderData,
} from './reorder-reminder'
import {
  WINBACK,
  WinbackEmail,
  isWinbackData,
} from './winback'
import {
  THRESHOLD_ALERT,
  ThresholdAlertEmail,
  isThresholdAlertData,
} from './threshold-alert'
import {
  NPS_REQUEST,
  NpsRequestEmail,
  isNpsRequestData,
} from './nps-request'
import {
  GUEST_DESIGN,
  GuestDesignEmail,
  isGuestDesignData,
} from './guest-design'
import {
  ARTWORK_APPROVAL,
  ArtworkApprovalEmail,
  isArtworkApprovalData,
} from './artwork-approval'
import {
  BOTTLE_SHOP_ORDER,
  BottleShopOrderTemplate,
  isBottleShopOrderData,
} from './bottle-shop-order'
import {
  TASK_OVERDUE,
  TaskOverdueEmail,
  isTaskOverdueData,
} from './task-overdue'
import {
  STALE_ORDER_OWNER_ALERT,
  StaleOrderOwnerAlertEmail,
  isStaleOrderOwnerAlertData,
} from './stale-order-owner-alert'
import {
  STALE_ORDER_MANAGER_ESCALATION,
  StaleOrderManagerEscalationEmail,
  isStaleOrderManagerEscalationData,
} from './stale-order-manager-escalation'
import {
  FULFILLMENT_ORDER_PLACED,
  FulfillmentOrderPlacedTemplate,
  isFulfillmentOrderPlacedData,
} from './fulfillment-order-placed'
import {
  QUOTE_CUSTOMER_ACTION,
  QuoteCustomerActionEmail,
  isQuoteCustomerActionData,
} from './quote-customer-action'
import {
  QUOTE_DESIGN_APPROVAL_REQUEST,
  QuoteDesignApprovalRequestEmail,
  isQuoteDesignApprovalRequestData,
} from './quote-design-approval-request'
import {
  TAX_INVOICE,
  TaxInvoiceEmail,
  isTaxInvoiceData,
} from './tax-invoice'
import {
  PRICING_AUDIT_DIGEST,
  PricingAuditDigestEmail,
  isPricingAuditDigestData,
} from './pricing-audit-digest'
import {
  JOB_ATTENTION,
  JobAttentionEmail,
  isJobAttentionData,
} from './job-attention'
import {
  CUSTOMER_MESSAGE,
  CustomerMessageEmail,
  isCustomerMessageData,
} from './customer-message'
import { DSP_JOB, DspJobEmail, isDspJobData } from './dsp-job'
import { STAFF_JOBS_TODAY, StaffJobsTodayEmail, isStaffJobsTodayData } from './staff-jobs-today'
import { STAFF_SUGGESTION, StaffSuggestionEmail, isStaffSuggestionData } from './staff-suggestion'
import {
  SUPPLIER_CATALOG_SYNC,
  SupplierCatalogSyncEmail,
  isSupplierCatalogSyncData,
} from './supplier-catalog-sync'

export const EmailTemplates = {
  INVITE_USER,
  ORDER_PLACED,
  ORDER_SHIPPED,
  CONTACT_SUBMISSION,
  CART_REMINDER,
  ORDER_PRODUCTION_STAGE,
  MONTHLY_DIGEST,
  WEEKLY_REPORT,
  REORDER_REMINDER,
  WINBACK,
  THRESHOLD_ALERT,
  NPS_REQUEST,
  ARTWORK_APPROVAL,
  BOTTLE_SHOP_ORDER,
  TASK_OVERDUE,
  STALE_ORDER_OWNER_ALERT,
  STALE_ORDER_MANAGER_ESCALATION,
  FULFILLMENT_ORDER_PLACED,
  QUOTE_CUSTOMER_ACTION,
  QUOTE_DESIGN_APPROVAL_REQUEST,
  TAX_INVOICE,
  PRICING_AUDIT_DIGEST,
  JOB_ATTENTION,
  CUSTOMER_MESSAGE,
  DSP_JOB,
  STAFF_JOBS_TODAY,
  STAFF_SUGGESTION,
  SUPPLIER_CATALOG_SYNC,
  GUEST_DESIGN,
} as const

export type EmailTemplateType = keyof typeof EmailTemplates

export function generateEmailTemplate(templateKey: string, data: unknown): ReactNode {
  switch (templateKey) {
    case EmailTemplates.INVITE_USER:
      if (!isInviteUserData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.INVITE_USER}"`
        )
      }
      return <InviteUserEmail {...data} />

    case EmailTemplates.ORDER_PLACED:
      if (!isOrderPlacedTemplateData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.ORDER_PLACED}"`
        )
      }
      return <OrderPlacedTemplate {...data} />

    case EmailTemplates.ORDER_SHIPPED:
      if (!isOrderShippedTemplateData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.ORDER_SHIPPED}"`
        )
      }
      return <OrderShippedTemplate {...data} />

    case EmailTemplates.CONTACT_SUBMISSION:
      if (!isContactSubmissionData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.CONTACT_SUBMISSION}"`
        )
      }
      return <ContactSubmissionEmail {...data} />

    case EmailTemplates.CART_REMINDER:
      if (!isCartReminderData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.CART_REMINDER}"`
        )
      }
      return <CartReminderEmail {...data} />

    case EmailTemplates.ORDER_PRODUCTION_STAGE:
      if (!isOrderProductionStageData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.ORDER_PRODUCTION_STAGE}"`
        )
      }
      return <OrderProductionStageTemplate {...data} />

    case EmailTemplates.MONTHLY_DIGEST:
      if (!isMonthlyDigestData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.MONTHLY_DIGEST}"`
        )
      }
      return <MonthlyDigestEmail {...data} />

    case EmailTemplates.WEEKLY_REPORT:
      if (!isWeeklyReportData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.WEEKLY_REPORT}"`
        )
      }
      return <WeeklyReportEmail {...data} />

    case EmailTemplates.REORDER_REMINDER:
      if (!isReorderReminderData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.REORDER_REMINDER}"`
        )
      }
      return <ReorderReminderEmail {...data} />

    case EmailTemplates.WINBACK:
      if (!isWinbackData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.WINBACK}"`
        )
      }
      return <WinbackEmail {...data} />

    case EmailTemplates.THRESHOLD_ALERT:
      if (!isThresholdAlertData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.THRESHOLD_ALERT}"`
        )
      }
      return <ThresholdAlertEmail {...data} />

    case EmailTemplates.NPS_REQUEST:
      if (!isNpsRequestData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.NPS_REQUEST}"`
        )
      }
      return <NpsRequestEmail {...data} />

    case EmailTemplates.GUEST_DESIGN:
      if (!isGuestDesignData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.GUEST_DESIGN}"`
        )
      }
      return <GuestDesignEmail {...data} />

    case EmailTemplates.ARTWORK_APPROVAL:
      if (!isArtworkApprovalData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.ARTWORK_APPROVAL}"`
        )
      }
      return <ArtworkApprovalEmail {...data} />

    case EmailTemplates.BOTTLE_SHOP_ORDER:
      if (!isBottleShopOrderData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.BOTTLE_SHOP_ORDER}"`
        )
      }
      return <BottleShopOrderTemplate {...data} />

    case EmailTemplates.TASK_OVERDUE:
      if (!isTaskOverdueData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.TASK_OVERDUE}"`
        )
      }
      return <TaskOverdueEmail {...data} />

    case EmailTemplates.STALE_ORDER_OWNER_ALERT:
      if (!isStaleOrderOwnerAlertData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.STALE_ORDER_OWNER_ALERT}"`
        )
      }
      return <StaleOrderOwnerAlertEmail {...data} />

    case EmailTemplates.STALE_ORDER_MANAGER_ESCALATION:
      if (!isStaleOrderManagerEscalationData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.STALE_ORDER_MANAGER_ESCALATION}"`
        )
      }
      return <StaleOrderManagerEscalationEmail {...data} />

    case EmailTemplates.FULFILLMENT_ORDER_PLACED:
      if (!isFulfillmentOrderPlacedData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.FULFILLMENT_ORDER_PLACED}"`
        )
      }
      return <FulfillmentOrderPlacedTemplate {...data} />

    case EmailTemplates.QUOTE_CUSTOMER_ACTION:
      if (!isQuoteCustomerActionData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.QUOTE_CUSTOMER_ACTION}"`
        )
      }
      return <QuoteCustomerActionEmail {...data} />

    case EmailTemplates.QUOTE_DESIGN_APPROVAL_REQUEST:
      if (!isQuoteDesignApprovalRequestData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.QUOTE_DESIGN_APPROVAL_REQUEST}"`
        )
      }
      return <QuoteDesignApprovalRequestEmail {...data} />

    case EmailTemplates.TAX_INVOICE:
      if (!isTaxInvoiceData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.TAX_INVOICE}"`
        )
      }
      return <TaxInvoiceEmail {...data} />

    case EmailTemplates.PRICING_AUDIT_DIGEST:
      if (!isPricingAuditDigestData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.PRICING_AUDIT_DIGEST}"`
        )
      }
      return <PricingAuditDigestEmail {...data} />

    case EmailTemplates.STAFF_JOBS_TODAY:
      if (!isStaffJobsTodayData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.STAFF_JOBS_TODAY}"`
        )
      }
      return <StaffJobsTodayEmail {...data} />

    case EmailTemplates.SUPPLIER_CATALOG_SYNC:
      if (!isSupplierCatalogSyncData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.SUPPLIER_CATALOG_SYNC}"`
        )
      }
      return <SupplierCatalogSyncEmail {...data} />

    case EmailTemplates.STAFF_SUGGESTION:
      if (!isStaffSuggestionData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.STAFF_SUGGESTION}"`
        )
      }
      return <StaffSuggestionEmail {...data} />

    case EmailTemplates.JOB_ATTENTION:
      if (!isJobAttentionData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.JOB_ATTENTION}"`
        )
      }
      return <JobAttentionEmail {...data} />

    case EmailTemplates.CUSTOMER_MESSAGE:
      if (!isCustomerMessageData(data)) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `Invalid data for template "${EmailTemplates.CUSTOMER_MESSAGE}"`
        )
      }
      return <CustomerMessageEmail {...data} />

    case EmailTemplates.DSP_JOB:
      if (!isDspJobData(data)) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid data for template "${EmailTemplates.DSP_JOB}"`)
      }
      return <DspJobEmail {...data} />

    default:
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Unknown template key: "${templateKey}"`
      )
  }
}

export {
  InviteUserEmail,
  OrderPlacedTemplate,
  OrderShippedTemplate,
  OrderProductionStageTemplate,
  MonthlyDigestEmail,
  ReorderReminderEmail,
  WinbackEmail,
  ThresholdAlertEmail,
  NpsRequestEmail,
  ArtworkApprovalEmail,
  BottleShopOrderTemplate,
  TaskOverdueEmail,
  StaleOrderOwnerAlertEmail,
  StaleOrderManagerEscalationEmail,
  FulfillmentOrderPlacedTemplate,
  QuoteCustomerActionEmail,
  QuoteDesignApprovalRequestEmail,
  TaxInvoiceEmail,
}
