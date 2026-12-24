# Bookable hours in studio setup

The Team & calendar setup step is named **Add bookable hours**. Its action opens a modal for the selected, authorized provider without navigating to the calendar. The scheduling settings page uses the same modal. Services and payment shortcuts remain on the standalone settings page but are omitted from the focused onboarding step.

The dialog and calendar reuse `BookableHoursFields` and `calendarHoursSchema`. The setup dialog loads existing hours and the studio timezone through the protected calendar GET endpoint, then saves only through calendar PUT. The existing authorization, artist isolation, native-provider check, calendar lock and overlap validation remain unchanged. Loading errors disable saving and offer retry; Cancel closes without writing. A successful save refreshes onboarding readiness, which continues to reflect actual saved configuration.

No new database migration, provider connection, booking, automation or messaging action is introduced. Verification uses a disposable local studio in DRAFT mode. Production checks must not save or clear a studio's hours without explicit authorization.

Mobile buttons use the same orange primary and rounded secondary treatment as studio setup. The hours dialog stacks Save above Cancel below 600px, with at least 48px touch targets. Verify both empty and populated dialogs in light/dark mode and check narrow layouts for horizontal overflow.
