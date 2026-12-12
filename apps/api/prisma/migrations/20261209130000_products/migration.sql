BEGIN TRY
BEGIN TRAN;

CREATE TABLE [dbo].[Products] (
    [ProductId] BIGINT NOT NULL IDENTITY(1,1),
    [BusinessId] BIGINT NOT NULL,
    [CategoryId] BIGINT,
    [UnitId] BIGINT NOT NULL,
    [Sku] NVARCHAR(50) NOT NULL,
    [Barcode] NVARCHAR(80),
    [Name] NVARCHAR(150) NOT NULL,
    [Description] NVARCHAR(500),
    [TrackInventory] BIT NOT NULL,
    [MinimumStockDefault] DECIMAL(18,3) NOT NULL CONSTRAINT [Products_MinimumStockDefault_df] DEFAULT 0,
    [IsActive] BIT NOT NULL,
    [CreatedAt] DATETIME2 NOT NULL CONSTRAINT [Products_CreatedAt_df] DEFAULT SYSUTCDATETIME(),
    [UpdatedAt] DATETIME2,
    CONSTRAINT [Products_pkey] PRIMARY KEY CLUSTERED ([ProductId]),
    CONSTRAINT [UQ_Products_BusinessId_Sku] UNIQUE NONCLUSTERED ([BusinessId], [Sku]),
    CONSTRAINT [AK_Products_BusinessId_ProductId] UNIQUE NONCLUSTERED ([BusinessId], [ProductId]),
    CONSTRAINT [CK_Products_MinimumStockDefault] CHECK ([MinimumStockDefault] >= 0),
    CONSTRAINT [Products_BusinessId_fkey]
        FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses]([BusinessId]) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT [Products_BusinessId_CategoryId_fkey]
        FOREIGN KEY ([BusinessId], [CategoryId]) REFERENCES [dbo].[ProductCategories]([BusinessId], [ProductCategoryId]) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT [Products_BusinessId_UnitId_fkey]
        FOREIGN KEY ([BusinessId], [UnitId]) REFERENCES [dbo].[UnitsOfMeasure]([BusinessId], [UnitId]) ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE NONCLUSTERED INDEX [IX_Products_BusinessId_Name] ON [dbo].[Products]([BusinessId], [Name]);
CREATE NONCLUSTERED INDEX [IX_Products_BusinessId_Barcode] ON [dbo].[Products]([BusinessId], [Barcode]);

COMMIT TRAN;
END TRY
BEGIN CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRAN;
THROW;
END CATCH
