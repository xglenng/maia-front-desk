# Studio logo generation

Owners with active studio access and an AI-enabled plan (including an eligible trial or AI add-on) can generate a logo in website setup or Studio Configuration. Existing upload and removal behavior is unchanged.

The server uses the existing OPENAI_API_KEY and the Images API with gpt-image-2.6-flare, one low-quality 1024-square transparent PNG per action. No automatic retries. Generated images are decoded and optimized to WebP, bounded to 512 KB. Provider responses are size-limited and requests time out after two minutes. Provider failures never expose raw errors or credentials.

Previews are returned privately with no-store caching and are not persisted. Only **Use this logo** uploads the reviewed preview through the existing studio logo endpoint. Cancel discards the preview; previous signed forms retain their archived assets.

Durable counters reuse auth_login_attempts under the studio-logo-generation namespace: three attempts per studio per rolling 24-hour window, including failed provider attempts. Atomic reservation prevents parallel requests exceeding the limit. No migration or new environment variable is required. Draft mode, messaging, appointments and payment processing are unaffected.

Validation: unit tests cover brief validation, one-call provider behavior, invalid images and failures. The disposable PostgreSQL integration test covers authentication, owner access, origin protection, plan gating, tenant identifier rejection, separate studio limits, unsaved previews and explicit saving. Production smoke testing should generate one fictional unsaved logo, never replace a customer's logo. Rollback by deploying the previous commit; no stored-data rollback is needed.
