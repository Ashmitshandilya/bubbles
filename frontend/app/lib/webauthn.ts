// WebAuthn glue for the app lock: the server speaks base64url JSON, the browser speaks ArrayBuffers. Pure and tested without a browser.

export function bytesToB64url(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function b64urlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(text.length / 4) * 4, "=");
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

type Json = Record<string, unknown>;

function record(value: unknown): Json {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("bad options");
  return value as Json;
}

function descriptors(value: unknown): PublicKeyCredentialDescriptor[] {
  return (Array.isArray(value) ? value : []).map((item) => {
    const d = record(item);
    return { type: "public-key", id: b64urlToBytes(String(d.id)), transports: Array.isArray(d.transports) ? (d.transports as AuthenticatorTransport[]) : undefined };
  });
}

/** The server's registration options as `navigator.credentials.create` wants them. Throws on options that are not shaped like WebAuthn's. */
export function creationOptions(raw: unknown): PublicKeyCredentialCreationOptions {
  const o = record(raw);
  const user = record(o.user);
  return {
    rp: record(o.rp) as unknown as PublicKeyCredentialRpEntity,
    user: { id: b64urlToBytes(String(user.id)), name: String(user.name), displayName: String(user.displayName ?? user.name) },
    challenge: b64urlToBytes(String(o.challenge)),
    pubKeyCredParams: (Array.isArray(o.pubKeyCredParams) ? o.pubKeyCredParams : []) as PublicKeyCredentialParameters[],
    timeout: typeof o.timeout === "number" ? o.timeout : undefined,
    attestation: (o.attestation as AttestationConveyancePreference | undefined) ?? "none",
    authenticatorSelection: o.authenticatorSelection ? (record(o.authenticatorSelection) as AuthenticatorSelectionCriteria) : undefined,
    excludeCredentials: descriptors(o.excludeCredentials),
  };
}

/** The server's unlock options as `navigator.credentials.get` wants them. */
export function requestOptions(raw: unknown): PublicKeyCredentialRequestOptions {
  const o = record(raw);
  return {
    challenge: b64urlToBytes(String(o.challenge)),
    rpId: typeof o.rpId === "string" ? o.rpId : undefined,
    timeout: typeof o.timeout === "number" ? o.timeout : undefined,
    userVerification: (o.userVerification as UserVerificationRequirement | undefined) ?? "required",
    allowCredentials: descriptors(o.allowCredentials),
  };
}

/** What the browser made, as the JSON the server checks. */
export function registrationJson(credential: PublicKeyCredential): Json {
  const response = credential.response as AuthenticatorAttestationResponse;
  return {
    id: credential.id,
    rawId: bytesToB64url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: {},
    response: {
      clientDataJSON: bytesToB64url(response.clientDataJSON),
      attestationObject: bytesToB64url(response.attestationObject),
      transports: typeof response.getTransports === "function" ? response.getTransports() : [],
    },
  };
}

export function assertionJson(credential: PublicKeyCredential): Json {
  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    id: credential.id,
    rawId: bytesToB64url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: {},
    response: {
      clientDataJSON: bytesToB64url(response.clientDataJSON),
      authenticatorData: bytesToB64url(response.authenticatorData),
      signature: bytesToB64url(response.signature),
      userHandle: response.userHandle ? bytesToB64url(response.userHandle) : null,
    },
  };
}
