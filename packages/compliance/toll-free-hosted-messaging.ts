export function hostedAppointmentMessaging(businessName: string) {
 return {
  UseCaseCategories: ['CUSTOMER_CARE','ACCOUNT_NOTIFICATIONS'],
  UseCaseSummary: 'The studio sends appointment updates and responds to client inquiries. Clients opt in via a separate, optional unchecked SMS checkbox on the studio’s public booking form.',
  ProductionMessageSample: `${businessName}: Thanks for getting in touch. We received your appointment request and will reply with next steps. Reply STOP to opt out or HELP for help.`,
 };
}
