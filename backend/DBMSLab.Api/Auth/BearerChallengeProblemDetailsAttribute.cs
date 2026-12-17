namespace DBMSLab.Api.Auth;

/// <summary>Opts an action into a ProblemDetails response for a JWT challenge.</summary>
[AttributeUsage(AttributeTargets.Method)]
internal sealed class BearerChallengeProblemDetailsAttribute : Attribute;
