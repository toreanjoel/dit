// The simulator signs requests with the same code the server verifies them
// with, so a change to the signing scheme breaks both at once.
export { signRequest, newNonce } from "../../apps/server/src/signing.js";
