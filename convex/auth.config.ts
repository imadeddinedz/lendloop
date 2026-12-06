const clerkJwtIssuerDomain = process.env.CLERK_JWT_ISSUER_DOMAIN;

const authConfig = {
  providers: clerkJwtIssuerDomain
    ? [
        {
          domain: clerkJwtIssuerDomain,
          applicationID: "convex",
        },
      ]
    : [],
};

export default authConfig;
