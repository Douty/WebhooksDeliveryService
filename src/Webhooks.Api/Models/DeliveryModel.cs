public enum DeliveryStatus
{
    Pending, 
    Succeeded,
    Failed
}

public class Delivery
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required Guid EventId {get; set;}
    public required Guid SubscriptionId {get; set;}
    public DeliveryStatus Status {get; set;} = DeliveryStatus.Pending;
    public int AttemptCount {get; set;}
    public DateTimeOffset NextAttemptAt {get; set;} = DateTimeOffset.UtcNow;
    public DateTimeOffset? LastAttemptAt {get; set;}
    public int? LastStatusCode {get; set;}
    public string? LastError {get; set;}
    public int? LastDurationMs {get; set;}
    public string? LastRequestHeaders {get; set;}
    public string? LastRequestBody {get; set;}
    public string? LastResponseBody {get; set;}
    public Event Event {get; set;} = null!;
    public Subscription Subscription { get; set; } = null!;

}