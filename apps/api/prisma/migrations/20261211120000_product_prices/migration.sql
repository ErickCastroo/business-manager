BEGIN TRY
BEGIN TRAN;

CREATE TABLE [dbo].[ProductPrices] (
    [ProductPriceId] BIGINT NOT NULL IDENTITY(1,1),
    [BusinessId] BIGINT NOT NULL,
    [ProductId] BIGINT NOT NULL,
    [CurrencyCode] CHAR(3) NOT NULL,
    [SalePrice] DECIMAL(19,4) NOT NULL,
    [UpdatedAt] DATETIME2 NOT NULL CONSTRAINT [ProductPrices_UpdatedAt_df] DEFAULT SYSUTCDATETIME(),
    CONSTRAINT [ProductPrices_pkey] PRIMARY KEY CLUSTERED ([ProductPriceId]),
    CONSTRAINT [UQ_ProductPrices_BusinessId_ProductId_CurrencyCode] UNIQUE NONCLUSTERED ([BusinessId], [ProductId], [CurrencyCode]),
    CONSTRAINT [CK_ProductPrices_SalePrice] CHECK ([SalePrice] >= 0),
    CONSTRAINT [ProductPrices_BusinessId_fkey]
        FOREIGN KEY ([BusinessId]) REFERENCES [dbo].[Businesses]([BusinessId]) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT [ProductPrices_BusinessId_ProductId_fkey]
        FOREIGN KEY ([BusinessId], [ProductId]) REFERENCES [dbo].[Products]([BusinessId], [ProductId]) ON DELETE NO ACTION ON UPDATE NO ACTION,
    CONSTRAINT [ProductPrices_CurrencyCode_fkey]
        FOREIGN KEY ([CurrencyCode]) REFERENCES [dbo].[Currencies]([CurrencyCode]) ON DELETE NO ACTION ON UPDATE NO ACTION
);

COMMIT TRAN;
END TRY
BEGIN CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRAN;
THROW;
END CATCH
