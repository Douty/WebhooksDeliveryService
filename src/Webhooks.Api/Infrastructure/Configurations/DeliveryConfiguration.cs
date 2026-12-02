using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Webhook.Api.Infrastructure.Configurations;

public class DeliveryConfiguration : IEntityTypeConfiguration<Delivery>
{
    public void Configure(EntityTypeBuilder<Delivery> builder)
    {
        // Store "Pending" / "Succeeded" / "Failed" instead of 0 / 1 / 2
        builder.Property(d => d.Status).HasConversion<string>();

        // The worker's query: WHERE Status = 'Pending' AND NextAttemptAt <= now()
        builder.HasIndex(d => new { d.Status, d.NextAttemptAt });

        builder.HasOne(d => d.Event)
            .WithMany()
            .HasForeignKey(d => d.EventId)
            .OnDelete(DeleteBehavior.Cascade);

        // Deleting a subscription also deletes its delivery history
        builder.HasOne(d => d.Subscription)
            .WithMany()
            .HasForeignKey(d => d.SubscriptionId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
