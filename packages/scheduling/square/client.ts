import type {SquareVerifiedPayment} from '@/packages/payments/square-policy';
import { isLosslessNumber, parse, parseLosslessNumber } from 'lossless-json';
import { squareApiVersion, squareBaseUrl } from './config';

export class SquareApiError extends Error {
  readonly errors: SquareErrorDetail[];
  readonly codes: string[];

  constructor(readonly status: number, errors: SquareErrorDetail[] | string[]) {
    super('Square API request failed.');
    this.name = 'SquareApiError';
    this.errors = errors.map(error => typeof error === 'string' ? { code: error } : error);
    this.codes = this.errors.map(error => error.code || 'UNKNOWN');
  }
}

export type SquareErrorDetail = { category?: string; code?: string; detail?: string; field?: string };
type SquareErrorBody = { errors?: unknown };
type SquareLocation = { id: string; name: string; status?: string; timezone?: string };
type SquareTeamMember = { id: string; given_name?: string; family_name?: string; status?: string };
export type SquareJsonInt64 = number | bigint | string | ReturnType<typeof parseLosslessNumber>;
type SquareCatalogObject = {
  category_data?: {name?:string};
  id: string;
  type: string;
  version?: SquareJsonInt64;
  item_data?: { name?: string; product_type?: string; category_id?:string; categories?:Array<{id:string}>; variations?: Array<{ id: string }> };
  item_variation_data?: { sku?:string; name?: string; item_id?: string; service_duration?: SquareJsonInt64; pricing_type?: string; price_money?: { amount?: SquareJsonInt64; currency?: string } };
};
export type SquareServiceVariation = { id: string; version: string | null; name: string; durationMinutes: number | null; priceCents?: number | null; currency?: string | null; pricingType?: string; sku?:string|null; category?:string|null };
export type SquareAvailability = {
  start_at?: string;
  location_id?: string;
  appointment_segments?: Array<{ service_variation_id?: string; team_member_id?: string; duration_minutes?: SquareJsonInt64 }>;
};

function summarizeSquareAvailability(value: SquareAvailability) {
  return {
    start_at: value.start_at,
    location_id: value.location_id,
    appointment_segments: (value.appointment_segments || []).map(segment => ({
      service_variation_id: segment.service_variation_id,
      team_member_id: segment.team_member_id,
      duration_minutes: segment.duration_minutes,
    })),
  };
}

export class SquareApiClient {
  constructor(
    private readonly accessToken: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly baseUrl = squareBaseUrl(),
  ) {}

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      ...init,
      redirect:'error',
      signal:init.signal??AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Square-Version': squareApiVersion(),
        'Content-Type': 'application/json',
        ...init.headers,
      },
    });
    const bodyText = await response.text();
    let body: unknown = {};
    try {
      body = parse(bodyText, null, { parseNumber: parseLosslessNumber });
    } catch {
      body = {};
    }
    const parsedBody = body as SquareErrorBody;

    if (!response.ok) {
      const errors = squareErrorDetails(parsedBody);

      console.error(JSON.stringify({
        event: 'square_api_error',
        path,
        status: response.status,
        errors: errors.map(error => ({
          category: error.category,
          code: error.code,
          field: error.field,
        })),
      }));

      throw new SquareApiError(response.status, errors);
    }

    return body as T;
  }

  // Shared authenticated request path retains timeout and redirect protections.
  async financialRequest(path:string,body?:unknown,method?:'PUT'):Promise<unknown>{
    if(!/^\/v2\/(invoices|orders|customers|refunds)(?:\/|$)/.test(path))throw Error('Unsupported financial endpoint.');
    if(method && !/^\/v2\/(customers|invoices)\/[^/]+$/.test(path))throw Error('Unsupported financial update.');
    return this.request(path,body===undefined?{}:{method:method||'POST',body:JSON.stringify(body)});
  }

  async retrieveTokenStatus() {
    return this.request<{
      scopes?: string[];
      expires_at?: string;
      client_id?: string;
      merchant_id?: string;
    }>('/oauth2/token/status', {
      method: 'POST',
    });
  }

  async retrievePayment(id:string){
    const body=await this.request<{payment?:SquareVerifiedPayment}>(`/v2/payments/${encodeURIComponent(id)}`);
    if(!body.payment)throw new SquareApiError(502,['PAYMENT_RESPONSE_INVALID']);
    if(body.payment.amount_money){
      const amount=squareSafeNumber(body.payment.amount_money.amount);
      if(amount===null)throw new SquareApiError(502,['PAYMENT_AMOUNT_INVALID']);
      body.payment.amount_money.amount=amount;
    }
    if(body.payment.refunded_money){
      const amount=squareSafeNumber(body.payment.refunded_money.amount);
      if(amount===null)throw new SquareApiError(502,['PAYMENT_REFUND_INVALID']);
      body.payment.refunded_money.amount=amount;
    }
    return body.payment;
  }

  async retrieveBooking(id: string) {
    const body = await this.request<{ booking?: SquareAvailability & { id: string; status?: string; customer_id?: string } }>(`/v2/bookings/${encodeURIComponent(id)}`);
    return body.booking;
  }

  async retrieveCustomer(id: string) {
    const body = await this.request<{ customer?: { id: string; phone_number?: string } }>(`/v2/customers/${encodeURIComponent(id)}`);
    return body.customer;
  }

  async listLocations() {
    const body = await this.request<{ locations?: SquareLocation[] }>('/v2/locations');
    return (body.locations || []).filter(location => location.id && location.status !== 'INACTIVE').map(location => ({ id: location.id, name: location.name || location.id, timezone: location.timezone || 'UTC' }));
  }

  async searchTeamMembers() {
    const members: SquareTeamMember[] = [];
    let cursor: string | undefined;
    do {
      const body = await this.request<{ team_members?: SquareTeamMember[]; cursor?: string }>('/v2/team-members/search', {
        method: 'POST',
        body: JSON.stringify({ query: { filter: { status: 'ACTIVE' } }, limit: 100, ...(cursor ? { cursor } : {}) }),
      });
      members.push(...(body.team_members || []));
      cursor = body.cursor;
    } while (cursor);
    return members.filter(member => member.id).map(member => ({
      id: member.id,
      name: [member.given_name, member.family_name].filter(Boolean).join(' ') || member.id,
    }));
  }

  async listServiceVariations(includePricingType=false): Promise<SquareServiceVariation[]> { return this.listImportVariations(includePricingType,'SERVICES'); }
  async listRetailVariations(): Promise<SquareServiceVariation[]> { return this.listImportVariations(true,'ITEMS'); }
  private async listImportVariations(includePricingType:boolean,kind:'SERVICES'|'ITEMS'): Promise<SquareServiceVariation[]> {
    const items = new Map<string, SquareCatalogObject>();
    const variations = new Map<string, SquareCatalogObject>();
    const categories = new Map<string,string>();
    let cursor: string | undefined;
    let pages=0;
    const seenCursors=new Set<string>();
    do {
      if(includePricingType&&++pages>30)throw new Error("Square catalog exceeds the import page limit.");
      const body = await this.request<{ objects?: SquareCatalogObject[]; related_objects?: SquareCatalogObject[]; cursor?: string }>('/v2/catalog/search', {
        method: 'POST',
        body: JSON.stringify({ object_types: kind==='ITEMS'?['ITEM','ITEM_VARIATION','CATEGORY']:['ITEM', 'ITEM_VARIATION'], include_related_objects: true, ...(cursor ? { cursor } : {}) }),
      });
      for (const object of [...(body.objects || []), ...(body.related_objects || [])]) {
        if (object.type === 'CATEGORY' && object.category_data?.name) categories.set(object.id,object.category_data.name);
        if (object.type === 'ITEM') {items.set(object.id, object);for(const nested of object.item_data?.variations||[])if('item_variation_data' in nested)variations.set(nested.id,nested as SquareCatalogObject);}
        if (object.type === 'ITEM_VARIATION') variations.set(object.id, object);
      }
      cursor = body.cursor;
      if(includePricingType&&cursor){if(seenCursors.has(cursor))throw new Error("Repeated Square catalog cursor.");seenCursors.add(cursor);}
    } while (cursor);

    const services: SquareServiceVariation[] = [];
    for (const item of items.values()) {
      if(!item.item_data)continue;
      if (kind==='SERVICES'?item.item_data?.product_type !== 'APPOINTMENTS_SERVICE':!['REGULAR'].includes(item.item_data?.product_type||'REGULAR')) continue;
      const referencedVariationIds = new Set((item.item_data.variations || []).map(reference => reference.id));
      for (const variation of variations.values()) {
        if (variation.item_variation_data?.item_id !== item.id && !referencedVariationIds.has(variation.id)) continue;
        if (variation?.type !== 'ITEM_VARIATION' || !variation.item_variation_data) continue;
        const durationMs = squareSafeNumber(variation.item_variation_data.service_duration);
        services.push({
          id: variation.id,
          version: squareInt64String(variation.version),
          name: [item.item_data.name, variation.item_variation_data.name].filter(Boolean).join(' · ') || variation.id,
          durationMinutes: durationMs == null ? null : Math.ceil(durationMs / 60_000),
          priceCents: variation.item_variation_data.pricing_type === "FIXED_PRICING" ? squareSafeNumber(variation.item_variation_data.price_money?.amount) : null,
          currency: variation.item_variation_data.price_money?.currency ?? null,
          ...(includePricingType?{pricingType:variation.item_variation_data.pricing_type}:{}),
          ...(kind==='ITEMS'?{sku:variation.item_variation_data.sku||null,category:(item.item_data?.categories||[]).map(ref=>categories.get(ref.id)).filter(Boolean).join(', ')||categories.get(item.item_data?.category_id||'')||null}:{}),
        });
      }
    }
    return services;
  }

  async createCustomer(input: { idempotencyKey: string; givenName: string; familyName?: string | null; email?: string | null; phone?: string | null; referenceId: string }) {
    const body = await this.request<{ customer?: { id?: string } }>('/v2/customers', {
      method: 'POST',
      body: JSON.stringify({
        idempotency_key: input.idempotencyKey,
        given_name: input.givenName,
        ...(input.familyName ? { family_name: input.familyName } : {}),
        ...(input.email ? { email_address: input.email } : {}),
        ...(input.phone ? { phone_number: input.phone } : {}),
        reference_id: input.referenceId,
      }),
    });
    if (!body.customer?.id) throw new Error('Square customer creation returned no customer ID.');
    return body.customer.id;
  }

  async createPaymentLink(input: {
    idempotencyKey: string;
    locationId: string;
    amountCents: number;
    description: string;
    appointmentId: string;
  }) {
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
      throw new Error('Square payment amount must be a positive integer.');
    }

    const body = await this.request<{
      payment_link?: {
        id?: string;
        order_id?: string;
        url?: string;
      };
    }>('/v2/online-checkout/payment-links', {
      method: 'POST',
      body: JSON.stringify({
        idempotency_key: input.idempotencyKey,
        description: `Maia deposit for appointment ${input.appointmentId}`,
        quick_pay: {
          name: input.description,
          price_money: {
            amount: input.amountCents,
            currency: 'USD',
          },
          location_id: input.locationId,
        },
      }),
    });

    const link = body.payment_link;

    if (!link?.id || !link.order_id || !link.url) {
      throw new Error('Square payment link creation returned an incomplete response.');
    }

    return {
      id: link.id,
      orderId: link.order_id,
      url: link.url,
    };
  }

  async deletePaymentLink(paymentLinkId: string) {
    await this.request(`/v2/online-checkout/payment-links/${encodeURIComponent(paymentLinkId)}`, { method: 'DELETE' });
  }

  async createBooking(input: { idempotencyKey: string; locationId: string; customerId: string; startAt: string; durationMinutes: number; serviceVariationId: string; serviceVariationVersion: string; teamMemberId: string }) {
    const body = await this.request<{ booking?: { id?: string; start_at?: string; status?: string } }>('/v2/bookings', {
      method: 'POST',
      body: JSON.stringify({
        idempotency_key: input.idempotencyKey,
        booking: {
          location_id: input.locationId,
          customer_id: input.customerId,
          start_at: input.startAt,
          appointment_segments: [{
            duration_minutes: input.durationMinutes,
            service_variation_id: input.serviceVariationId,
            service_variation_version: Number(input.serviceVariationVersion),
            team_member_id: input.teamMemberId,
          }],
        },
      }),
    });
    if (!body.booking?.id || !body.booking.start_at) throw new Error('Square booking creation returned an incomplete booking.');
    return body.booking;
  }

  async searchAvailability(input: {
    locationId: string;
    serviceVariationId: string;
    teamMemberId?: string | null;
    startAt: string;
    endAt: string;
  }) {
    const segmentFilter: Record<string, unknown> = { service_variation_id: input.serviceVariationId };
    if (input.teamMemberId) segmentFilter.team_member_id_filter = { any: [input.teamMemberId] };
    const request = {
      method: 'POST',
      body: JSON.stringify({ query: { filter: {
        start_at_range: { start_at: input.startAt, end_at: input.endAt },
        location_id: input.locationId,
        segment_filters: [segmentFilter],
      } } }),
    } satisfies RequestInit;
    console.info(JSON.stringify({
      event: 'square_availability_search_request',
      locationId: input.locationId,
      serviceVariationId: input.serviceVariationId,
      teamMemberId: input.teamMemberId || null,
      startAt: input.startAt,
      endAt: input.endAt,
    }));
    const result = await this.request<{ availabilities?: SquareAvailability[] }>('/v2/bookings/availability/search', request);
    const availabilities = result.availabilities || [];
    console.info(JSON.stringify({
      event: 'square_availability_search_response',
      rawAvailabilityCount: availabilities.length,
      availabilities: availabilities.map(summarizeSquareAvailability),
    }));
    return result;
  }
}

function squareErrorDetails(body: unknown): SquareErrorDetail[] {
  if (!body || typeof body !== 'object' || !Array.isArray((body as SquareErrorBody).errors)) return [];
  return ((body as SquareErrorBody).errors as unknown[]).map(error => {
    if (!error || typeof error !== 'object') return {};
    const value = error as Record<string, unknown>;
    return {
      ...(typeof value.category === 'string' ? { category: value.category } : {}),
      ...(typeof value.code === 'string' ? { code: value.code } : {}),
      ...(typeof value.detail === 'string' ? { detail: value.detail } : {}),
      ...(typeof value.field === 'string' ? { field: value.field } : {}),
    };
  });
}

export function squareInt64String(value: SquareJsonInt64 | undefined): string | null {
  if (value == null) return null;
  if (isLosslessNumber(value)) {
    const text = value.toString();
    return /^\d+$/.test(text) ? text : null;
  }
  if (typeof value === 'bigint') return value >= 0n ? value.toString() : null;
  if (typeof value === 'string') return /^\d+$/.test(value) ? value : null;
  return Number.isSafeInteger(value) && value >= 0 ? String(value) : null;
}

export function squareSafeNumber(value: SquareJsonInt64 | undefined): number | null {
  const decimal = squareInt64String(value);
  if (decimal == null) return null;
  const bigintValue = BigInt(decimal);
  return bigintValue <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(bigintValue) : null;
}
