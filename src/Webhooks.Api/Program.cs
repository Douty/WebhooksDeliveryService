using Microsoft.EntityFrameworkCore;
using Webhook.Api.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();

builder.Services.AddValidation();

builder.Services.AddDbContext<WebhooksDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("Webhooks")));

var app = builder.Build();


app.UseExceptionHandler();     // unhandled exceptions -> 500 problem details (no stack traces to clients)
app.UseStatusCodePages();      // empty 4xx/5xx responses -> problem details

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();          // /openapi/v1.json
}

app.UseHttpsRedirection();

// Finds every class that implements IEndpoints and lets it map its routes
var endpointTypes = typeof(Program).Assembly.GetTypes()
    .Where(t => t is { IsClass: true, IsAbstract: false } && t.IsAssignableTo(typeof(IEndpoints)));

foreach (var type in endpointTypes)
{
    var endpoints = (IEndpoints)Activator.CreateInstance(type)!;
    endpoints.RegisterEndpoints(app);
}

app.Run();