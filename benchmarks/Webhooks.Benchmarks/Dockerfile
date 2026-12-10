FROM mcr.microsoft.com/dotnet/sdk:11.0 AS build
WORKDIR /src

COPY global.json ./
COPY src/Webhooks.Api/Webhooks.Api.csproj src/Webhooks.Api/
COPY benchmarks/Webhooks.Benchmarks/Webhooks.Benchmarks.csproj benchmarks/Webhooks.Benchmarks/
RUN dotnet restore benchmarks/Webhooks.Benchmarks/Webhooks.Benchmarks.csproj

COPY src/Webhooks.Api/ src/Webhooks.Api/
COPY benchmarks/Webhooks.Benchmarks/ benchmarks/Webhooks.Benchmarks/
RUN dotnet publish benchmarks/Webhooks.Benchmarks/Webhooks.Benchmarks.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:11.0 AS final
WORKDIR /app
COPY --from=build /app/publish .

ENTRYPOINT ["dotnet", "Webhooks.Benchmarks.dll"]
