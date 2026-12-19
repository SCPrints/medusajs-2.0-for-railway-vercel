import { Text, Section, Hr, Row, Column } from 'react-email'
import * as React from 'react'
import { Base, OrderSourceBanner, STYLES, NAVY, SLATE, BORDER, BG_SUBTLE } from './base'
import { OrderDTO, OrderAddressDTO } from '@medusajs/framework/types'
import type { OpenQuoteSummary } from '../../../lib/open-quotes'

export const ORDER_PLACED = 'order-placed'

function formatPrice(amount: number, currencyCode: string): string {
  return new Intl.NumberFormat('en-AU', {
    style: 'currency',
    currency: currencyCode.toUpperCase(),
    minimumFractionDigits: 2,
  }).format(amount)
}

interface OrderPlacedPreviewProps {
  order: OrderDTO & { display_id: string; summary: { raw_current_order_total: { value: number } } }
  shippingAddress: OrderAddressDTO
}

export interface OrderPlacedTemplateProps {
  order: OrderDTO & { display_id: string; summary: { raw_current_order_total: { value: number } } }
  shippingAddress: OrderAddressDTO
  preview?: string
  /** When `merchant`, copy is aimed at the shop inbox instead of the customer. */
  audience?: 'customer' | 'merchant'
  /** Merchant only: the customer's open quotes — see lib/open-quotes.ts. */
  openQuotes?: OpenQuoteSummary[] | null
  /** Merchant only: where the quotes link goes. */
  adminQuotesUrl?: string | null
  /** Customer's purchase-order number (order.metadata.po_number); shown when set. */
  poNumber?: string | null
  /** Merchant only: Staff vs Online banner (lib/order-source.ts). */
  orderSource?: { by: 'staff' | 'online'; label: string } | null
  /** Merchant only: the cart's "Need it sooner?" request (metadata.rush_request). Price not agreed. */
  rushRequest?: { tier: 'priority' | 'express'; needed_by?: string } | null
}

export const isOrderPlacedTemplateData = (data: any): data is OrderPlacedTemplateProps =>
  typeof data.order === 'object' && typeof data.shippingAddress === 'object'

export const OrderPlacedTemplate: React.FC<OrderPlacedTemplateProps> & {
  PreviewProps: OrderPlacedPreviewProps
} = ({
  order,
  shippingAddress,
  preview,
  audience = 'customer',
  openQuotes,
  adminQuotesUrl,
  poNumber,
  orderSource,
  rushRequest,
}) => {
  const isMerchant = audience === 'merchant'
  const effectivePreview =
    preview ??
    (isMerchant
      ? `New order #${order.display_id}`
      : 'Your order has been placed!')
  const eyebrow = isMerchant ? 'New order' : 'Order confirmation'
  const title = isMerchant ? 'New order received' : 'Thanks for your order'

  // A POS sale's address carries no name (review 2-19), so fall back rather than print "Hi ,".
  const fullName = [shippingAddress?.first_name, shippingAddress?.last_name].filter(Boolean).join(' ').trim()

  const items = order.items ?? []
  // Team-store order: it prints with the whole store's run (Docs/TEAM_STORES_SPEC.md).
  const teamStoreClosesAt = (items as any[]).find((i) => i?.metadata?.team_store_closes_at)?.metadata
    ?.team_store_closes_at as string | undefined

  return (
    <Base preview={effectivePreview}>
      <Text style={STYLES.eyebrow}>
        Order #{order.display_id} &middot; {eyebrow}
      </Text>
      <Text style={STYLES.h1}>{title}</Text>
      {isMerchant ? <OrderSourceBanner source={orderSource} /> : null}

      {isMerchant ? (
        <Section style={{ margin: '20px 0 0' }}>
          <Text style={{ ...STYLES.body, margin: 0 }}>
            <strong style={{ color: NAVY }}>Customer:</strong>{' '}
            {fullName || order.email || '—'}
          </Text>
          <Text style={{ ...STYLES.body, margin: '4px 0 0' }}>
            <strong style={{ color: NAVY }}>Email:</strong>{' '}
            {order.email ?? '—'}
          </Text>
          <Text style={{ ...STYLES.body, margin: '4px 0 0' }}>
            <strong style={{ color: NAVY }}>Internal id:</strong> {order.id}
          </Text>
          {rushRequest ? (
            <Text style={{ ...STYLES.body, margin: '12px 0 0', fontWeight: 700, color: '#b91c1c' }}>
              Rush asked for: {rushRequest.tier === 'express' ? 'Express' : 'Priority'}
              {rushRequest.needed_by
                ? `, needed by ${new Date(`${rushRequest.needed_by}T00:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' })}`
                : ''}
              . Price not agreed yet.
            </Text>
          ) : null}
          {openQuotes?.length ? (
            <Section
              style={{
                margin: '16px 0 0',
                padding: '12px 16px',
                background: '#fff7ed',
                border: '1px solid #fdba74',
                borderRadius: '8px',
              }}
            >
              <Text style={{ ...STYLES.body, margin: 0, fontWeight: 700, color: NAVY }}>
                This customer also has{' '}
                {openQuotes.length === 1 ? 'an open quote' : `${openQuotes.length} open quotes`}{' '}
                &mdash; it is not part of this order.
              </Text>
              {openQuotes.map((q) => (
                <Text key={q.id} style={{ ...STYLES.body, margin: '6px 0 0', fontSize: '14px', color: SLATE }}>
                  <strong style={{ color: NAVY }}>{q.public_id}</strong> &middot; {q.status} &middot;{' '}
                  {new Date(q.created_at).toLocaleDateString('en-AU', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    timeZone: 'Australia/Sydney',
                  })}
                  {q.subject ? <> &middot; {q.subject}</> : null}
                </Text>
              ))}
              {adminQuotesUrl ? (
                <Text style={{ ...STYLES.body, margin: '8px 0 0', fontSize: '14px' }}>
                  <a href={adminQuotesUrl} style={{ color: NAVY }}>Open the quotes board</a>
                </Text>
              ) : null}
            </Section>
          ) : null}
        </Section>
      ) : (
        <Text style={STYLES.body}>
          Hi {fullName || 'there'},
          we&apos;ve received your order and will email you again as soon as
          it moves into production. Here&apos;s a copy for your records.
        </Text>
      )}

      <Hr style={STYLES.divider} />

      <Text style={STYLES.h2}>Order summary</Text>
      <Section
        style={{
          margin: '12px 0 0',
          padding: '12px 16px',
          background: BG_SUBTLE,
          borderRadius: '8px',
        }}
      >
        <Text style={{ margin: 0, fontSize: '14px', color: SLATE }}>
          <strong style={{ color: NAVY }}>Order:</strong> #{order.display_id}
        </Text>
        {poNumber ? (
          <Text style={{ margin: '4px 0 0', fontSize: '14px', color: SLATE }}>
            <strong style={{ color: NAVY }}>PO number:</strong> {poNumber}
          </Text>
        ) : null}
        {teamStoreClosesAt && !isMerchant ? (
          <Text style={{ margin: '4px 0 0', fontSize: '14px', color: SLATE }}>
            Your order prints when the store closes on{' '}
            {new Date(teamStoreClosesAt).toLocaleDateString('en-AU', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: 'Australia/Sydney',
            })}
            .
          </Text>
        ) : null}
        <Text style={{ margin: '4px 0 0', fontSize: '14px', color: SLATE }}>
          <strong style={{ color: NAVY }}>Placed:</strong>{' '}
          {/* The server runs in UTC: without the zone an 8 am Sydney order read as the day before. */}
          {new Date(order.created_at).toLocaleDateString('en-AU', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            timeZone: 'Australia/Sydney',
          })}
        </Text>
        <Text
          style={{
            margin: '8px 0 0',
            fontSize: '16px',
            fontWeight: 700,
            color: NAVY,
          }}
        >
          Total{' '}
          {formatPrice(
            order.summary.raw_current_order_total.value,
            order.currency_code
          )}
        </Text>
      </Section>

      <Hr style={STYLES.divider} />

      <Text style={STYLES.h2}>Shipping to</Text>
      <Text style={{ ...STYLES.body, margin: '6px 0 0' }}>
        {shippingAddress.address_1}
      </Text>
      <Text style={{ ...STYLES.body, margin: '2px 0 0' }}>
        {shippingAddress.city}, {shippingAddress.province}{' '}
        {shippingAddress.postal_code}
      </Text>
      <Text style={{ ...STYLES.body, margin: '2px 0 0' }}>
        {shippingAddress.country_code}
      </Text>

      <Hr style={STYLES.divider} />

      <Text style={STYLES.h2}>Items</Text>
      <Section
        style={{
          width: '100%',
          margin: '12px 0 0',
          border: `1px solid ${BORDER}`,
          borderRadius: '8px',
          overflow: 'hidden',
        }}
      >
        <Row
          style={{
            background: BG_SUBTLE,
            borderBottom: `1px solid ${BORDER}`,
          }}
        >
          <Column
            style={{
              padding: '10px 12px',
              fontWeight: 700,
              fontSize: '12px',
              color: NAVY,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
            }}
          >
            Item
          </Column>
          <Column
            style={{
              padding: '10px 12px',
              fontWeight: 700,
              fontSize: '12px',
              color: NAVY,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              textAlign: 'center',
              width: '60px',
            }}
          >
            Qty
          </Column>
          <Column
            style={{
              padding: '10px 12px',
              fontWeight: 700,
              fontSize: '12px',
              color: NAVY,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              textAlign: 'right',
              width: '90px',
            }}
          >
            Price
          </Column>
        </Row>
        {items.map((item, idx) => (
          <Row
            key={item.id}
            style={{
              borderBottom:
                idx === items.length - 1 ? 'none' : `1px solid ${BORDER}`,
            }}
          >
            <Column
              style={{ padding: '10px 12px', fontSize: '14px', color: SLATE }}
            >
              {/* product + variant (colour/size) so multi-colourway orders are
                  legible; variant-less custom lines (e.g. quote fees) fall
                  back to the line title instead of rendering blank. */}
              {item.product_title
                ? `${item.product_title}${
                    item.variant_title ? ` — ${item.variant_title}` : ''
                  }`
                : item.title}
            </Column>
            <Column
              style={{
                padding: '10px 12px',
                fontSize: '14px',
                color: SLATE,
                textAlign: 'center',
                width: '60px',
              }}
            >
              {/* Medusa 2.21 hands quantity over as a BigNumber object; React can't render it (#117-#119 emails failed). */}
              {Number(item.quantity)}
            </Column>
            <Column
              style={{
                padding: '10px 12px',
                fontSize: '14px',
                color: SLATE,
                textAlign: 'right',
                width: '90px',
                whiteSpace: 'nowrap',
              }}
            >
              {formatPrice(item.unit_price, order.currency_code)}
            </Column>
          </Row>
        ))}
      </Section>

      <Text style={{ ...STYLES.meta, margin: '24px 0 0' }}>
        Reply to this email if anything looks off and we&apos;ll sort it out.
      </Text>
    </Base>
  )
}

OrderPlacedTemplate.PreviewProps = {
  order: {
    id: 'test-order-id',
    display_id: 'ORD-123',
    created_at: new Date().toISOString(),
    email: 'test@example.com',
    currency_code: 'AUD',
    items: [
      { id: 'item-1', title: 'Item 1', product_title: 'Product 1', quantity: 2, unit_price: 10 },
      { id: 'item-2', title: 'Item 2', product_title: 'Product 2', quantity: 1, unit_price: 25 }
    ],
    shipping_address: {
      first_name: 'Test',
      last_name: 'User',
      address_1: '123 Main St',
      city: 'Anytown',
      province: 'CA',
      postal_code: '12345',
      country_code: 'US'
    },
    summary: { raw_current_order_total: { value: 45 } }
  },
  shippingAddress: {
    first_name: 'Test',
    last_name: 'User',
    address_1: '123 Main St',
    city: 'Anytown',
    province: 'CA',
    postal_code: '12345',
    country_code: 'US'
  }
} as OrderPlacedPreviewProps

export default OrderPlacedTemplate
