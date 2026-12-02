
public class Event
{
    public Guid Id { get; set; } = Guid.CreateVersion7();
    public required string Type {get; set;}
    public required string Payload {get; set;}
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    
}