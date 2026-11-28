# @realkal/easy-pay

## 2.0.0

### Major Changes

- 0df9ce9: Add server-side direct charges and OTP authorization for custom checkout. Require stored order expectations for verification. Only a verified payment returns success or invokes onSuccess. Hosted checkout, pending payments, and public-key inline results now have explicit statuses. Use the server entry point for merchant credentials.
