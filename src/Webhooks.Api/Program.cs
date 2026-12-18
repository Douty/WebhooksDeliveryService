using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Webhook.Api.Infrastructure;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();

builder.Services.AddValidation();

// Enums go out as "Pending" instead of 0
builder.Services.ConfigureHttpJsonOptions(o =>
    o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));

builder.Services.AddDbContext<WebhooksDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("Webhooks")));

builder.Services.AddSingleton(new WebhookNetworkPolicy(AllowLoopback: builder.Environment.IsDevelopment()));

builder.Services.AddHttpClient("webhooks", client => client.Timeout = TimeSpan.FromSeconds(10))
    .ConfigurePrimaryHttpMessageHandler(services =>
        WebhookHttpHandler.Create(services.GetRequiredService<WebhookNetworkPolicy>()));


builder.Services.AddHealthChecks()
    .AddDbContextCheck<WebhooksDbContext>();

builder.Services.AddScoped<DeliverySender>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<HookInbox>();
builder.Services.AddHostedService<DeliveryWorker>();
var app = builder.Build();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<WebhooksDbContext>();
    await db.Database.MigrateAsync();
}

app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseHttpsRedirection();

app.MapHealthChecks("/health");


var endpointTypes = typeof(Program).Assembly.GetTypes()
    .Where(t => t is { IsClass: true, IsAbstract: false } && t.IsAssignableTo(typeof(IEndpoints)));

foreach (var type in endpointTypes)
{
    var endpoints = (IEndpoints)Activator.CreateInstance(type)!;
    endpoints.RegisterEndpoints(app);
}

app.Run();