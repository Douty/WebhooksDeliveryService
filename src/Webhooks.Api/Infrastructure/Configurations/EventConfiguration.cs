using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Webhook.Api.Infrastructure.Configurations;

public class EventConfiguration : IEntityTypeConfiguration<Event>
{
    public void Configure(EntityTypeBuilder<Event> builder)
    {
        // jsonb: Postgres rejects invalid JSON and lets us query inside it later
        builder.Property(e => e.Payload).HasColumnType("jsonb");
    }
}
