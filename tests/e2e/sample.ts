// A real synthetic wrapped unit (not from Oracle) for driving the UI in E2E.
// Its inflated body is the "demo" package body below.
export const SAMPLE_WRAPPED = `CREATE OR REPLACE PACKAGE BODY demo wrapped
a000000
354
abcd
b2 130
RnxiBNIwD2JYLpea05CLhoaaiFwwbiqu1/+sfC80+I7HXp3PBKXBDn1rcD1gYhqJ
1knrcFzTlF6zwcSUAH7C2oJYWC6hNBsMGBZYu7hQsZ5W9vtBB1FFGU8NYBA8aWDV
w4AWjmM+0YPFb63QbAzOBx4Epc/9zLMCDmUf5BLfyd3tom6lWdPRqkeRQDWWBDmM
UhFs80xl+ffCRHTopajqoDWmNVRg/hQueFYb0fWuAlqixh74vCzkjBDrSVyclrKM
y0NOs7l7rqmbvoH2MyCWBV1yObRSS7ZT+TjZeblzpbJaxoB5
/`;

// A distinctive line that appears in the unwrapped output.
export const SAMPLE_OUTPUT_MARKER = 'FUNCTION area(r NUMBER) RETURN NUMBER';

export const NOT_WRAPPED = 'SELECT 1 FROM dual;\n-- nothing wrapped here';
